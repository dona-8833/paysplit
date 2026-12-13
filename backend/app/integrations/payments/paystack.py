import hashlib
import hmac
import json
import time
from typing import Any

import httpx

from app.core.config import get_settings
from app.integrations.payments.base import DedicatedAccount, ProviderError, ProviderTimeout

#: What a live account asks the customer for (sent to Paystack, never stored by PaySplit).
LIVE_PROVISIONING_FIELDS: tuple[dict[str, Any], ...] = (
    {
        "key": "bvn",
        "label": "BVN",
        "type": "number",
        "required": True,
        "pattern": r"\d{11}",
        "sensitive": True,
    },
    {
        "key": "account_number",
        "label": "Your bank account number",
        "type": "number",
        "required": True,
        "pattern": r"\d{10}",
        "sensitive": True,
    },
    {
        "key": "bank_code",
        "label": "Your bank's code",
        "type": "number",
        "required": True,
        "pattern": r"\d{3,6}",
        "sensitive": False,
    },
)

class PaystackProvider:
    def __init__(self) -> None:
        self.settings = get_settings()

    def capabilities(self) -> dict[str, object]:
        # Live accounts need the customer validated against their BVN and a bank account in their
        # name (Paystack's rule for Nigerian DVAs): the app asks for these, sends them on and never
        # stores them. Test mode needs nothing.
        fields = LIVE_PROVISIONING_FIELDS if self.settings.paystack_mode == "live" else []
        return {
            "supports_dedicated_accounts": True,
            "provisioning_fields": [dict(field) for field in fields],
            "supports_transfers": True,
        }

    async def _request(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        headers = {
            "Authorization": f"Bearer {self.settings.paystack_secret_key}",
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(
                base_url=self.settings.paystack_base_url,
                timeout=self.settings.paystack_timeout_seconds,
                headers=headers,
            ) as client:
                response = await client.request(method, path, **kwargs)
        except httpx.TimeoutException as error:
            raise ProviderTimeout("Paystack request timed out") from error
        except httpx.HTTPError as error:
            raise ProviderError("Paystack request failed") from error
        try:
            body = response.json()
        except ValueError as error:
            raise ProviderError("Paystack returned invalid JSON") from error
        if response.status_code >= 500:
            raise ProviderError(str(body.get("message", "Paystack server error")))
        if response.status_code >= 400 or body.get("status") is False:
            raise ProviderError(str(body.get("message", "Paystack rejected the request")))
        return body

    async def create_customer(
        self, user_ref: str, first_name: str, last_name: str, email: str, phone_e164: str
    ) -> str:
        try:
            body = await self._request(
                "POST",
                "/customer",
                json={
                    "email": email,
                    "first_name": first_name,
                    "last_name": last_name,
                    "phone": phone_e164,
                    "metadata": {"paysplit_user_id": user_ref},
                },
            )
        except ProviderError as error:
            if "exist" not in str(error).lower() and "already" not in str(error).lower():
                raise
            existing = await self._request("GET", f"/customer/{email}")
            return str(existing["data"]["customer_code"])
        return str(body["data"]["customer_code"])

    async def create_dedicated_account(
        self, customer_ref: str, provisioning_fields: dict[str, str]
    ) -> DedicatedAccount:
        customer = await self._request("GET", f"/customer/{customer_ref}")
        existing = (customer.get("data") or {}).get("dedicated_account")
        if existing and existing.get("id"):
            return self._account(existing)
        if self.settings.paystack_mode == "live":
            return await self._assign_live(customer.get("data") or {}, provisioning_fields)
        body = await self._request(
            "POST",
            "/dedicated_account",
            json={
                "customer": customer_ref,
                "preferred_bank": self.settings.paystack_preferred_bank,
            },
        )
        return self._account(body.get("data") or {})

    async def _assign_live(
        self, customer: dict[str, Any], fields: dict[str, str]
    ) -> DedicatedAccount:
        """Live: validate the customer and assign the account in one call. Paystack finishes it in
        the background (dedicatedaccount.assign.* webhooks); until then the account is pending and
        reads ask again (get_dedicated_account by customer)."""
        missing = [
            field["key"] for field in LIVE_PROVISIONING_FIELDS if not fields.get(field["key"])
        ]
        if missing:
            raise ProviderError("Paystack live accounts need: " + ", ".join(missing))
        await self._request(
            "POST",
            "/dedicated_account/assign",
            json={
                "email": customer.get("email"),
                "first_name": customer.get("first_name"),
                "last_name": customer.get("last_name"),
                "phone": customer.get("phone"),
                "preferred_bank": self.settings.paystack_preferred_bank,
                "country": "NG",
                "bvn": fields["bvn"],
                "account_number": fields["account_number"],
                "bank_code": fields["bank_code"],
            },
        )
        return DedicatedAccount("pending")

    async def get_dedicated_account(
        self, customer_ref: str | None = None, account_ref: str | None = None
    ) -> DedicatedAccount:
        if account_ref:
            body = await self._request("GET", f"/dedicated_account/{account_ref}")
        elif customer_ref:
            body = await self._request("GET", f"/customer/{customer_ref}")
            data = (body.get("data") or {}).get("dedicated_account") or {}
            return self._account(data)
        else:
            raise ProviderError("Paystack account reference is required")
        return self._account(body.get("data") or {})

    def _account(self, data: dict[str, Any]) -> DedicatedAccount:
        bank = data.get("bank") or {}
        active = bool(data.get("assigned") and data.get("active") and data.get("account_number"))
        return DedicatedAccount(
            "active" if active else "pending",
            str(data.get("id")) if data.get("id") else None,
            data.get("account_number"),
            data.get("account_name"),
            bank.get("name"),
            bank.get("code"),
            bank.get("slug"),
        )

    def verify_signature(self, headers: dict[str, str], raw_body: bytes) -> bool:
        allowlist = {
            value.strip()
            for value in self.settings.paystack_webhook_ip_allowlist.split(",")
            if value.strip()
        }
        if (
            allowlist
            and headers.get("x-real-ip", headers.get("x-forwarded-for", "").split(",")[0].strip())
            not in allowlist
        ):
            return False
        signed = headers.get("paystack-signature")
        secret = self.settings.paystack_webhook_secret
        if signed and secret:
            values = dict(item.split("=", 1) for item in signed.split(",") if "=" in item)
            try:
                if abs(time.time() - int(values["t"])) > 300:
                    return False
            except (KeyError, ValueError):
                return False
            expected = hmac.new(
                secret.encode(), f"{values['t']}.".encode() + raw_body, hashlib.sha512
            ).hexdigest()
            return any(
                hmac.compare_digest(expected, part.split(":", 1)[-1])
                for part in signed.split(",")
                if part.startswith("v1=")
            )
        legacy = headers.get("x-paystack-signature")
        if not legacy:
            return False
        expected = hmac.new(
            self.settings.paystack_secret_key.encode(), raw_body, hashlib.sha512
        ).hexdigest()
        return hmac.compare_digest(expected, legacy)

    def parse_event(self, raw_body: bytes) -> dict[str, object]:
        body = json.loads(raw_body)
        event = str(body.get("event", ""))
        data = body.get("data") or {}
        if event in {"dedicatedaccount.assign.success", "assigndedicatedaccount.success"}:
            customer = data.get("customer") or {}
            account = data.get("dedicated_account") or data
            return {
                "type": "AccountAssigned",
                "external_event_id": f"{event}:{customer.get('customer_code')}",
                "customer_code": customer.get("customer_code"),
                "account": account,
            }
        if event in {"dedicatedaccount.assign.failed", "assigndedicatedaccount.failed"}:
            customer = data.get("customer") or {}
            return {
                "type": "AccountAssignFailed",
                "external_event_id": f"{event}:{customer.get('customer_code')}",
                "customer_code": customer.get("customer_code"),
            }
        if event in {"transfer.success", "transfer.failed", "transfer.reversed"}:
            # Payouts (PAYOUTS_MODE=provider). The status is re-read from Paystack before use.
            return {
                "type": "TransferUpdate",
                "external_event_id": f"{event}:{data.get('reference')}",
                "reference": data.get("reference"),
            }
        channel = data.get("channel") or (data.get("authorization") or {}).get("channel")
        if event == "charge.success" and channel == "dedicated_nuban":
            auth = data.get("authorization") or {}
            return {
                "type": "InboundCredit",
                "external_event_id": f"{event}:{data.get('reference')}",
                "reference": data.get("reference"),
                "receiver_account_number": auth.get("receiver_bank_account_number"),
                "sender_name": (data.get("customer") or {}).get("first_name"),
                "narration": data.get("reason"),
            }
        return {
            "type": "Ignored",
            "external_event_id": f"{event}:{data.get('id') or data.get('reference')}",
        }

    async def verify_inbound(self, reference: str) -> dict[str, object]:
        body = await self._request("GET", f"/transaction/verify/{reference}")
        data = body.get("data") or {}
        auth = data.get("authorization") or {}
        return {
            "status_raw": data.get("status"),
            "amount_minor": data.get("amount"),
            "currency": data.get("currency"),
            "receiver_account_number": auth.get("receiver_bank_account_number"),
            "paid_at": data.get("paid_at"),
            "is_available": data.get("status") == "success" and data.get("currency") == "NGN",
        }

    async def list_banks(self) -> list[dict[str, str]]:
        body = await self._request("GET", "/bank", params={"country": "nigeria"})
        return [
            {"code": str(row["code"]), "name": str(row["name"])} for row in body.get("data", [])
        ]

    async def resolve_account(self, bank_code: str, account_number: str) -> dict[str, str]:
        return (
            await self._request(
                "GET",
                "/bank/resolve",
                params={"account_number": account_number, "bank_code": bank_code},
            )
        ).get("data", {})

    async def create_recipient(
        self, bank_code: str, account_number: str, account_name: str
    ) -> str:
        body = await self._request(
            "POST",
            "/transferrecipient",
            json={
                "type": "nuban",
                "name": account_name,
                "account_number": account_number,
                "bank_code": bank_code,
                "currency": "NGN",
            },
        )
        return str((body.get("data") or {})["recipient_code"])

    async def initiate_transfer(
        self, amount_minor: int, recipient_ref: str, reference: str, reason: str
    ) -> dict[str, object]:
        body = await self._request(
            "POST",
            "/transfer",
            json={
                "source": "balance",
                "amount": amount_minor,
                "recipient": recipient_ref,
                "reference": reference,
                "reason": reason,
                "currency": "NGN",
            },
        )
        return dict(body.get("data") or {})

    async def verify_transfer(self, reference: str) -> dict[str, object]:
        body = await self._request("GET", f"/transfer/verify/{reference}")
        return dict(body.get("data") or {})

    async def requery_dedicated_account(self, account_number: str) -> DedicatedAccount:
        body = await self._request(
            "GET", "/dedicated_account/requery", params={"account_number": account_number}
        )
        return self._account(body.get("data") or {})

    async def create_dedicated_account_customer(
        self, *args: Any, **kwargs: Any
    ) -> DedicatedAccount:
        raise NotImplementedError

    def simulate_inbound(self, account_number: str, amount_minor: int) -> None:
        raise NotImplementedError("Use Paystack's demo bank app to pay into a test DVA")
