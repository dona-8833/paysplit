import io
import json
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request

import pytest

from app.core.config import Settings
from app.integrations.email import brevo_client
from app.integrations.email.brevo_client import (
    BREVO_SEND_URL,
    DEVELOPMENT_MESSAGE_ID,
    BrevoEmailClient,
    parse_sender,
)
from app.integrations.email.client import EmailDeliveryError


def use_settings(monkeypatch: pytest.MonkeyPatch, **overrides: Any) -> None:
    settings = Settings(
        DATABASE_URL="sqlite://",
        brevo_api_key=overrides.pop("brevo_api_key", "xkeysib-test"),
        email_from=overrides.pop("email_from", "PaySplit <hello@paysplit.example>"),
    )
    monkeypatch.setattr(brevo_client, "get_settings", lambda: settings)


class FakeResponse(io.BytesIO):
    def __enter__(self) -> "FakeResponse":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()


def capture_urlopen(monkeypatch: pytest.MonkeyPatch, reply: bytes | Exception) -> list[Request]:
    calls: list[Request] = []

    def fake_urlopen(request: Request, timeout: float) -> FakeResponse:
        calls.append(request)
        if isinstance(reply, Exception):
            raise reply
        return FakeResponse(reply)

    monkeypatch.setattr(brevo_client, "urlopen", fake_urlopen)
    return calls


def send(client: BrevoEmailClient | None = None) -> str:
    return (client or BrevoEmailClient()).send(
        "ada@example.com", "Verify your PaySplit email", "<p>123456</p>", "123456", "notif-1"
    )


def test_sends_a_transactional_email_through_brevo(monkeypatch: pytest.MonkeyPatch) -> None:
    use_settings(monkeypatch)
    calls = capture_urlopen(monkeypatch, b'{"messageId": "<abc@smtp-relay.brevo.com>"}')

    assert send() == "<abc@smtp-relay.brevo.com>"

    request = calls[0]
    assert request.full_url == BREVO_SEND_URL
    assert request.get_method() == "POST"
    assert request.get_header("Api-key") == "xkeysib-test"
    assert request.get_header("Content-type") == "application/json"
    assert isinstance(request.data, bytes)
    assert json.loads(request.data) == {
        "sender": {"name": "PaySplit", "email": "hello@paysplit.example"},
        "to": [{"email": "ada@example.com"}],
        "subject": "Verify your PaySplit email",
        "htmlContent": "<p>123456</p>",
        "textContent": "123456",
        "headers": {"X-PaySplit-Notification-Id": "notif-1"},
    }


def test_skips_sending_without_an_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    use_settings(monkeypatch, brevo_api_key="")
    calls = capture_urlopen(monkeypatch, b"{}")

    assert send() == DEVELOPMENT_MESSAGE_ID
    assert calls == []


def test_reports_brevo_errors_without_leaking_the_key(monkeypatch: pytest.MonkeyPatch) -> None:
    use_settings(monkeypatch)
    body = io.BytesIO(b'{"code": "unauthorized", "message": "Key not found"}')
    capture_urlopen(monkeypatch, HTTPError(BREVO_SEND_URL, 401, "Unauthorized", {}, body))  # type: ignore[arg-type]

    with pytest.raises(EmailDeliveryError) as raised:
        send()

    assert raised.value.status == 401
    assert raised.value.code == "unauthorized"
    assert "Key not found" in str(raised.value)
    assert "xkeysib-test" not in str(raised.value)


def test_reports_network_failures(monkeypatch: pytest.MonkeyPatch) -> None:
    use_settings(monkeypatch)
    capture_urlopen(monkeypatch, URLError("connection refused"))

    with pytest.raises(EmailDeliveryError, match="Could not reach Brevo"):
        send()


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (
            "PaySplit <hello@paysplit.example>",
            {"name": "PaySplit", "email": "hello@paysplit.example"},
        ),
        # No name given: still sent as PaySplit, never as the address's local part.
        ("hello@paysplit.example", {"name": "PaySplit", "email": "hello@paysplit.example"}),
        # Quotes pasted around the whole value in a hosting dashboard.
        (
            '"Team <hello@paysplit.example>"',
            {"name": "Team", "email": "hello@paysplit.example"},
        ),
        ("'hello@paysplit.example'", {"name": "PaySplit", "email": "hello@paysplit.example"}),
    ],
)
def test_parses_the_sender(value: str, expected: dict[str, str]) -> None:
    assert parse_sender(value) == expected


def test_rejects_an_invalid_sender() -> None:
    with pytest.raises(EmailDeliveryError, match="EMAIL_FROM"):
        parse_sender("PaySplit")


def test_the_demo_account_is_never_emailed(monkeypatch: pytest.MonkeyPatch) -> None:
    """Its address may belong to a real person: with the demo account on, nothing goes to it."""
    settings = Settings(
        DATABASE_URL="sqlite://",
        brevo_api_key="xkeysib-test",
        email_from="PaySplit <hello@paysplit.example>",
        demo_account_enabled=True,
        demo_account_email="test@gmail.com",
    )
    monkeypatch.setattr(brevo_client, "get_settings", lambda: settings)
    calls = capture_urlopen(monkeypatch, b'{"messageId": "m1"}')
    message_id = BrevoEmailClient().send("Test@Gmail.com", "Hi", "<p>Hi</p>", "Hi", "key-1")
    assert message_id.startswith("demo-suppressed") and calls == []
    BrevoEmailClient().send("someone@example.com", "Hi", "<p>Hi</p>", "Hi", "key-2")
    assert len(calls) == 1
