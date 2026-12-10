"""Didit webhook signature and freshness checks.

See https://docs.didit.me/integration/webhooks. Order matters:
1. Verify an HMAC-SHA256 signature with the shared secret (constant-time compare):
   X-Signature-V2 over canonical JSON (recommended), X-Signature over the raw bytes, or
   X-Signature-Simple over "{timestamp}:{session_id}:{status}:{webhook_type}" as a last resort.
   During a secret rotation Didit also sends "-Previous" headers signed with the old secret.
2. Only then check freshness, using the body's own `timestamp` (covered by the signature), never the
   X-Timestamp header (not signed, so a replayed request could carry a fresh one).

X-Signature-Simple does not cover the decision. That is acceptable here because the decision is
never read from the webhook: the handler re-fetches it from Didit's API.
"""

import hashlib
import hmac
import json
from collections.abc import Iterable
from datetime import datetime

MAX_AGE_SECONDS = 300

SIGNATURE_HEADERS = ("x-signature-v2", "x-signature", "x-signature-simple")


def shorten_floats(value: object) -> object:
    """Match Didit's canonical form: whole-valued floats serialise as integers (1.0 -> 1)."""
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, dict):
        return {key: shorten_floats(item) for key, item in value.items()}
    if isinstance(value, list):
        return [shorten_floats(item) for item in value]
    return value


def canonical_v2(body: object) -> bytes:
    """Sorted keys, compact separators, unescaped Unicode: the bytes X-Signature-V2 signs."""
    return json.dumps(
        shorten_floats(body), sort_keys=True, separators=(",", ":"), ensure_ascii=False
    ).encode()


def simple_message(body: dict[str, object]) -> bytes:
    def part(key: str) -> str:
        value = body.get(key)
        return "" if value is None else str(value)

    fields = ("timestamp", "session_id", "status", "webhook_type")
    return ":".join(part(key) for key in fields).encode()


def _hmac(secret: str, message: bytes) -> str:
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def signature_matches(
    headers: dict[str, str], raw_body: bytes, body: dict[str, object], secrets: Iterable[str]
) -> bool:
    """True when any Didit signature header (current or "-previous") matches any of our secrets."""
    messages = {
        "x-signature-v2": canonical_v2(body),
        "x-signature": raw_body,
        "x-signature-simple": simple_message(body),
    }
    usable = [secret for secret in secrets if secret]
    for name in SIGNATURE_HEADERS:
        received = [headers.get(name, ""), headers.get(f"{name}-previous", "")]
        for secret in usable:
            expected = _hmac(secret, messages[name])
            for candidate in received:
                if candidate and hmac.compare_digest(candidate, expected):
                    return True
    return False


def is_fresh(body: dict[str, object], now: datetime) -> bool:
    """The signed body `timestamp` (Unix seconds) is within 5 minutes of now."""
    value = body.get("timestamp")
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return False
    try:
        timestamp = float(value)
    except ValueError:
        return False
    return abs(now.timestamp() - timestamp) <= MAX_AGE_SECONDS


def verify(headers: dict[str, str], raw_body: bytes, secrets: Iterable[str], now: datetime) -> bool:
    """Signature first, then freshness. `headers` must have lower-case names."""
    try:
        body = json.loads(raw_body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return False
    if not isinstance(body, dict):
        return False
    return signature_matches(headers, raw_body, body, secrets) and is_fresh(body, now)


def sign(body: dict[str, object], secret: str) -> dict[str, str]:
    """Headers Didit would send for `body` (tests and local tools). Send `raw_body(body)`."""
    return {
        "X-Signature-V2": _hmac(secret, canonical_v2(body)),
        "X-Signature": _hmac(secret, raw_body(body)),
        "X-Signature-Simple": _hmac(secret, simple_message(body)),
    }


def raw_body(body: dict[str, object]) -> bytes:
    return json.dumps(body, separators=(",", ":")).encode()
