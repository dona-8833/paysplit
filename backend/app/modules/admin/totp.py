"""Time-based one-time codes (RFC 6238, SHA-1, 6 digits, 30 s) for admin sign-in.

Authenticator apps (Google Authenticator, 1Password, Authy) all read this format from an otpauth://
URI. A code is accepted one step either side of now, for clock drift, and never twice: the caller
keeps the last step used and passes it back as `after_step`.
"""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote, urlencode

STEP_SECONDS = 30
DIGITS = 6
DRIFT_STEPS = 1


def new_secret() -> str:
    """A random 160-bit secret, base32 without padding, as authenticator apps expect."""
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _key(secret_base32: str) -> bytes:
    padded = secret_base32.upper() + "=" * (-len(secret_base32) % 8)
    return base64.b32decode(padded)


def code_at(secret_base32: str, step: int) -> str:
    digest = hmac.new(_key(secret_base32), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return f"{value % 10**DIGITS:0{DIGITS}d}"


def current_step(at: float | None = None) -> int:
    return int((time.time() if at is None else at) // STEP_SECONDS)


def now_code(secret_base32: str, at: float | None = None) -> str:
    return code_at(secret_base32, current_step(at))


def match_step(
    secret_base32: str, code: str, at: float | None = None, after_step: int | None = None
) -> int | None:
    """The time step `code` belongs to, if it is valid now and newer than `after_step`."""
    if len(code) != DIGITS or not code.isdigit():
        return None
    now = current_step(at)
    for step in range(now - DRIFT_STEPS, now + DRIFT_STEPS + 1):
        if after_step is not None and step <= after_step:
            continue
        if hmac.compare_digest(code_at(secret_base32, step), code):
            return step
    return None


def otpauth_uri(secret_base32: str, issuer: str, account: str) -> str:
    label = quote(f"{issuer}:{account}", safe="")
    query = urlencode(
        {
            "secret": secret_base32,
            "issuer": issuer,
            "algorithm": "SHA1",
            "digits": DIGITS,
            "period": STEP_SECONDS,
        }
    )
    return f"otpauth://totp/{label}?{query}"
