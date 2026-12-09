"""Password, token-code, and JWT helpers used by authentication."""

import base64
import hashlib
import hmac
import json
import secrets
import time
from datetime import UTC, datetime
from uuid import UUID

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from app.core.config import get_settings

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except VerificationError:
        return False


def generate_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_code(user_id: UUID, purpose: str, code: str) -> str:
    message = f"{user_id}:{purpose}:{code}".encode()
    return hmac.new(get_settings().token_hmac_secret.encode(), message, hashlib.sha256).hexdigest()


def create_access_token(user_id: UUID, token_version: int) -> tuple[str, int]:
    settings = get_settings()
    now = int(time.time())
    expires = now + settings.access_token_ttl_minutes * 60
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": str(user_id),
        "aud": "paysplit-user",
        "iat": now,
        "exp": expires,
        "tv": token_version,
    }

    def enc(value: object) -> str:
        return (
            base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode())
            .rstrip(b"=")
            .decode()
        )

    body = f"{enc(header)}.{enc(payload)}"
    signature = hmac.new(settings.jwt_secret.encode(), body.encode(), hashlib.sha256).digest()
    return (
        f"{body}.{base64.urlsafe_b64encode(signature).rstrip(b'=').decode()}",
        settings.access_token_ttl_minutes * 60,
    )


def decode_access_token(token: str) -> dict[str, object] | None:
    try:
        header, payload, signature = token.split(".")
        body = f"{header}.{payload}"
        expected = (
            base64.urlsafe_b64encode(
                hmac.new(get_settings().jwt_secret.encode(), body.encode(), hashlib.sha256).digest()
            )
            .rstrip(b"=")
            .decode()
        )
        if not hmac.compare_digest(signature, expected):
            return None
        decoded = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if decoded.get("aud") != "paysplit-user" or int(decoded["exp"]) < int(time.time()):
            return None
        return decoded
    except (ValueError, KeyError, TypeError, json.JSONDecodeError, ValueError):
        return None


def new_refresh_token() -> str:
    return secrets.token_urlsafe(32)


def refresh_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def utc_now() -> datetime:
    return datetime.now(UTC)
