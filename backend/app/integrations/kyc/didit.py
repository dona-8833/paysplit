import hashlib
import hmac
import json
from datetime import UTC, datetime
from uuid import UUID

import httpx

from app.core.config import get_settings
from app.integrations.kyc.base import (
    NormalizedDecision,
    ProviderError,
    ProviderSession,
    ProviderTimeout,
)


class DiditKycProvider:
    def __init__(self) -> None:
        self.settings = get_settings()

    async def create_session(
        self,
        user_id: UUID,
        workflow_id: str,
        expected_first_name: str,
        expected_last_name: str,
        callback_url: str,
    ) -> ProviderSession:
        payload = {
            "workflow_id": workflow_id,
            "vendor_data": str(user_id),
            "callback": callback_url,
            "metadata": {"user_id": str(user_id)},
            "language": "en",
            "expected_details": {
                "first_name": expected_first_name,
                "last_name": expected_last_name,
            },
        }
        try:
            async with httpx.AsyncClient(
                base_url=self.settings.didit_base_url, timeout=httpx.Timeout(10.0, connect=5.0)
            ) as client:
                response = await client.post(
                    "/v3/session/", headers={"x-api-key": self.settings.didit_api_key}, json=payload
                )
                response.raise_for_status()
        except httpx.TimeoutException as error:
            raise ProviderTimeout("Didit timed out") from error
        except httpx.HTTPError as error:
            raise ProviderError("Didit session creation failed") from error
        body = response.json()
        return ProviderSession(
            str(body["session_id"]), str(body["url"]), str(body.get("status", "Not Started"))
        )

    async def get_decision(self, session_id: str) -> NormalizedDecision:
        try:
            async with httpx.AsyncClient(
                base_url=self.settings.didit_base_url, timeout=httpx.Timeout(10.0, connect=5.0)
            ) as client:
                response = await client.get(
                    f"/v3/session/{session_id}/decision/",
                    headers={"x-api-key": self.settings.didit_api_key},
                )
                response.raise_for_status()
        except httpx.TimeoutException as error:
            raise ProviderTimeout("Didit timed out") from error
        except httpx.HTTPError as error:
            raise ProviderError("Didit decision lookup failed") from error
        return self._decision(response.json())

    async def verify_webhook(self, headers: dict[str, str], raw_body: bytes, now: datetime) -> bool:
        timestamp = headers.get("x-timestamp")
        if not timestamp or abs(now.timestamp() - float(timestamp)) > 300:
            return False
        secrets = [self.settings.didit_webhook_secret, self.settings.didit_webhook_secret_previous]
        compact = json.dumps(
            json.loads(raw_body), sort_keys=True, separators=(",", ":"), ensure_ascii=False
        ).encode()
        for secret in secrets:
            if not secret:
                continue
            v2 = hmac.new(secret.encode(), compact, hashlib.sha256).hexdigest()
            raw = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
            if hmac.compare_digest(headers.get("x-signature-v2", ""), v2) or hmac.compare_digest(
                headers.get("x-signature", ""), raw
            ):
                return True
        return False

    def parse_webhook(self, raw_body: bytes) -> dict[str, object]:
        body = json.loads(raw_body)
        return {
            key: body.get(key)
            for key in (
                "event_id",
                "webhook_type",
                "session_id",
                "status",
                "vendor_data",
                "created_at",
            )
        }

    def map_status(self, status_raw: str) -> str:
        return {
            "Not Started": "in_progress",
            "In Progress": "in_progress",
            "In Review": "pending_review",
            "Declined": "rejected",
            "Resubmitted": "action_required",
            "Abandoned": "action_required",
            "Expired": "action_required",
            "Kyc Expired": "reverification_required",
            "Awaiting User": "in_progress",
        }.get(status_raw, "pending_review")

    def _decision(self, body: dict[str, object]) -> NormalizedDecision:
        return NormalizedDecision(
            str(body.get("status", "")),
            "passed" if body.get("id_verifications") else "not_started",
            "passed" if body.get("liveness_checks") else "not_started",
            "unknown",
            None,
            None,
            datetime.now(UTC),
        )
