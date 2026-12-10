"""Signed name-enquiry tokens.

POST /beneficiaries/resolve returns a token proving which name the provider gave for a bank and
account number; creating or changing a beneficiary sends it back instead of looking the name up
again. The token is HMAC-signed so a client can't change the name, the account or the expiry, and it
carries only a keyed hash of the account number.
"""

import base64
import hmac
import json
from datetime import UTC, datetime, timedelta
from uuid import UUID

from app.core.config import get_settings
from app.core.crypto import hmac_value
from app.core.exceptions import AppError


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _signature(payload: str) -> str:
    return hmac_value(f"beneficiary-lookup:{payload}", get_settings().beneficiary_hmac_key)


def account_digest(account_number: str) -> str:
    return hmac_value(account_number, get_settings().beneficiary_hmac_key)


def issue(
    user_id: UUID,
    bank_code: str,
    account_number: str,
    account_name: str,
    now: datetime | None = None,
) -> tuple[str, datetime]:
    expires_at = (now or datetime.now(UTC)) + timedelta(
        seconds=get_settings().beneficiary_lookup_token_ttl_seconds
    )
    payload = _b64(
        json.dumps(
            {
                "u": str(user_id),
                "b": bank_code,
                "a": account_digest(account_number),
                "n": account_name,
                "exp": int(expires_at.timestamp()),
            },
            separators=(",", ":"),
        ).encode()
    )
    return f"{payload}.{_signature(payload)}", expires_at


def verify(
    token: str, user_id: UUID, bank_code: str, account_number: str, now: datetime | None = None
) -> str:
    """The confirmed account name, or a 422 LOOKUP_MISMATCH / LOOKUP_EXPIRED."""
    mismatch = AppError(
        "LOOKUP_MISMATCH",
        "The account name check doesn't match these details. Check the name again.",
        422,
        fields={"account_number": "Check the account name again."},
    )
    payload, _, signature = token.partition(".")
    if not payload or not hmac.compare_digest(signature, _signature(payload)):
        raise mismatch
    try:
        claims = json.loads(_unb64(payload))
    except (ValueError, json.JSONDecodeError):
        raise mismatch from None
    if (
        claims.get("u") != str(user_id)
        or claims.get("b") != bank_code
        or not hmac.compare_digest(str(claims.get("a")), account_digest(account_number))
    ):
        raise mismatch
    if int(claims.get("exp", 0)) < int((now or datetime.now(UTC)).timestamp()):
        raise AppError(
            "LOOKUP_EXPIRED",
            "The account name check has expired. Check the name again.",
            422,
            fields={"account_number": "Check the account name again."},
        )
    return str(claims["n"])
