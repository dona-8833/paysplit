"""Password, token-code, and JWT helpers used by authentication."""

import hashlib
import hmac
import secrets
import time
from datetime import UTC, datetime
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from app.core.config import get_settings

# Argon2id with OWASP's recommended parameters (19 MiB, 2 passes, 1 lane). The library default
# (64 MiB, 3 passes, 4 lanes) costs most of a second on a small server for every sign-up and
# sign-in. Hashes made with other parameters still verify: each hash records its own.
_hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)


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


# Access tokens are short-lived HS256 JWTs. The refresh token is not a JWT: it's an opaque random
# string stored only as a hash, so it can be revoked.
JWT_ALGORITHM = "HS256"
JWT_AUDIENCE = "paysplit-user"
JWT_ISSUER = "paysplit-api"
# Tolerates small clock differences between servers when checking exp/iat.
JWT_LEEWAY_SECONDS = 10
_REQUIRED_CLAIMS = ["sub", "aud", "iss", "iat", "exp", "tv"]


def create_access_token(
    user_id: UUID, token_version: int, session_family: UUID | None = None
) -> tuple[str, int]:
    """
    A signed access token for the user, and its lifetime in seconds. `session_family` (claim
    "sid") names the refresh-token family it came from, so a request can tell which device it
    is: changing the password or email signs out every other device but keeps this one.
    """
    settings = get_settings()
    ttl = settings.access_token_ttl_minutes * 60
    now = int(time.time())
    payload = {
        "sub": str(user_id),
        "aud": JWT_AUDIENCE,
        "iss": JWT_ISSUER,
        "iat": now,
        "exp": now + ttl,
        # The user's token_version: bumping it on the user revokes every access token at once.
        "tv": token_version,
    }
    if session_family is not None:
        payload["sid"] = str(session_family)
    return jwt.encode(payload, settings.jwt_secret, algorithm=JWT_ALGORITHM), ttl


def decode_access_token(token: str) -> dict[str, object] | None:
    """The token's claims if its signature, audience, issuer and expiry check out, else None."""
    try:
        return jwt.decode(
            token,
            get_settings().jwt_secret,
            # Pinned: the token header never picks the algorithm (no "none", no RS/HS mixups).
            algorithms=[JWT_ALGORITHM],
            audience=JWT_AUDIENCE,
            issuer=JWT_ISSUER,
            leeway=JWT_LEEWAY_SECONDS,
            options={"require": _REQUIRED_CLAIMS},
        )
    except jwt.InvalidTokenError:
        return None


def create_admin_access_token(
    admin_id: UUID, role: str, token_version: int, session_family: UUID | None = None
) -> tuple[str, int]:
    settings = get_settings()
    ttl = settings.admin_access_ttl_seconds
    now = int(time.time())
    payload = {
        "sub": str(admin_id),
        "role": role,
        "aud": "paysplit-admin",
        "iss": JWT_ISSUER,
        "iat": now,
        "exp": now + ttl,
        "tv": token_version,
    }
    if session_family is not None:
        # The admin session this token belongs to: ending the session ends its tokens too.
        payload["sid"] = str(session_family)
    return jwt.encode(payload, settings.admin_jwt_secret, algorithm=JWT_ALGORITHM), ttl


def decode_admin_access_token(token: str) -> dict[str, object] | None:
    try:
        return jwt.decode(
            token,
            get_settings().admin_jwt_secret,
            algorithms=[JWT_ALGORITHM],
            audience="paysplit-admin",
            issuer=JWT_ISSUER,
            options={"require": ["sub", "aud", "iss", "iat", "exp", "tv", "role"]},
            leeway=JWT_LEEWAY_SECONDS,
        )
    except jwt.InvalidTokenError:
        return None


def new_refresh_token() -> str:
    return secrets.token_urlsafe(32)


def refresh_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def utc_now() -> datetime:
    return datetime.now(UTC)
