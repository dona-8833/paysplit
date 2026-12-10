import hashlib
import hmac
import json
from datetime import UTC, datetime

from app.integrations.kyc import didit_webhook

SECRET = "s" * 40
NOW = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)


def body(**overrides: object) -> dict[str, object]:
    return {
        "event_id": "e-1",
        "session_id": "sess-1",
        "status": "Approved",
        "webhook_type": "status.updated",
        "timestamp": int(NOW.timestamp()),
        "vendor_data": "user-1",
        "decision": {"score": 1.0, "name": "Adaéze"},
        **overrides,
    }


def lower(headers: dict[str, str]) -> dict[str, str]:
    return {key.lower(): value for key, value in headers.items()}


def test_v2_canonical_form_sorts_keys_keeps_unicode_and_shortens_whole_floats() -> None:
    canonical = didit_webhook.canonical_v2({"b": 1.0, "a": [2.5, 3.0], "c": "é"})
    assert canonical == '{"a":[2.5,3],"b":1,"c":"é"}'.encode()


def test_each_signature_header_is_accepted_on_its_own() -> None:
    payload = body()
    raw = didit_webhook.raw_body(payload)
    signed = lower(didit_webhook.sign(payload, SECRET))
    for name in ("x-signature-v2", "x-signature", "x-signature-simple"):
        assert didit_webhook.verify({name: signed[name]}, raw, [SECRET], NOW), name


def test_v2_survives_re_encoding_of_the_body() -> None:
    payload = body()
    signed = lower(didit_webhook.sign(payload, SECRET))
    # Same JSON, different bytes (spacing, escaped Unicode): raw signature breaks, V2 holds.
    reencoded = json.dumps(payload, indent=2, ensure_ascii=True).encode()
    assert didit_webhook.verify(
        {"x-signature-v2": signed["x-signature-v2"]}, reencoded, [SECRET], NOW
    )
    assert not didit_webhook.verify(
        {"x-signature": signed["x-signature"]}, reencoded, [SECRET], NOW
    )


def test_simple_signature_uses_the_documented_string() -> None:
    payload = body()
    expected = hmac.new(
        SECRET.encode(),
        f"{payload['timestamp']}:sess-1:Approved:status.updated".encode(),
        hashlib.sha256,
    ).hexdigest()
    assert lower(didit_webhook.sign(payload, SECRET))["x-signature-simple"] == expected


def test_wrong_secret_or_tampered_body_is_rejected() -> None:
    payload = body()
    signed = lower(didit_webhook.sign(payload, SECRET))
    raw = didit_webhook.raw_body(payload)
    assert not didit_webhook.verify(signed, raw, ["other" * 8], NOW)
    tampered = didit_webhook.raw_body(body(status="Declined"))
    assert not didit_webhook.verify(
        {"x-signature-v2": signed["x-signature-v2"]}, tampered, [SECRET], NOW
    )


def test_previous_secret_and_previous_headers_work_during_rotation() -> None:
    payload = body()
    raw = didit_webhook.raw_body(payload)
    old = lower(didit_webhook.sign(payload, "old" * 14))
    new = lower(didit_webhook.sign(payload, SECRET))
    # We still hold the old secret as "previous".
    assert didit_webhook.verify(old, raw, [SECRET, "old" * 14], NOW)
    # Didit sends the new signature and the old one under "-previous"; we only know the old secret.
    headers = {
        "x-signature-v2": new["x-signature-v2"],
        "x-signature-v2-previous": old["x-signature-v2"],
    }
    assert didit_webhook.verify(headers, raw, ["old" * 14], NOW)


def test_freshness_uses_the_signed_body_timestamp_not_the_header() -> None:
    stale = body(timestamp=int(NOW.timestamp()) - 301)
    signed = lower(didit_webhook.sign(stale, SECRET))
    raw = didit_webhook.raw_body(stale)
    # A replay with a freshened X-Timestamp header is still refused.
    signed["x-timestamp"] = str(int(NOW.timestamp()))
    assert not didit_webhook.verify(signed, raw, [SECRET], NOW)

    fresh = body(timestamp=int(NOW.timestamp()) - 299)
    assert didit_webhook.verify(
        lower(didit_webhook.sign(fresh, SECRET)), didit_webhook.raw_body(fresh), [SECRET], NOW
    )


def test_missing_timestamp_or_unreadable_body_is_rejected() -> None:
    payload = body()
    del payload["timestamp"]
    signed = lower(didit_webhook.sign(payload, SECRET))
    assert not didit_webhook.verify(signed, didit_webhook.raw_body(payload), [SECRET], NOW)
    assert not didit_webhook.verify({"x-signature": "x"}, b"not json", [SECRET], NOW)
    assert not didit_webhook.verify({"x-signature": "x"}, b"[1,2]", [SECRET], NOW)


def test_no_secret_configured_rejects_everything() -> None:
    payload = body()
    signed = lower(didit_webhook.sign(payload, SECRET))
    assert not didit_webhook.verify(signed, didit_webhook.raw_body(payload), ["", ""], NOW)
