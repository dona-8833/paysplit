"""Brevo transactional email (https://developers.brevo.com/reference/sendtransacemail)."""

import json
import logging
from email.utils import parseaddr
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from app.core.config import get_settings
from app.integrations.email.client import EmailDeliveryError

logger = logging.getLogger(__name__)

BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email"
DEVELOPMENT_MESSAGE_ID = "development-message"
DEFAULT_SENDER_NAME = "PaySplit"


def parse_sender(value: str) -> dict[str, str]:
    """Turn 'PaySplit <noreply@example.com>' (or a bare address) into Brevo's sender object.

    Emails always go out under a name: PaySplit unless EMAIL_FROM names another. Without one,
    inboxes show the address's local part (e.g. "noreply") as the sender.
    """
    name, address = parseaddr(value.strip().strip("\"'").strip())
    if not address or "@" not in address or " " in address:
        raise EmailDeliveryError(f"EMAIL_FROM is not a valid sender address: {value!r}")
    return {"name": name.strip() or DEFAULT_SENDER_NAME, "email": address}


class BrevoEmailClient:
    def __init__(self, timeout: float = 10) -> None:
        self.timeout = timeout

    def send(
        self,
        to: str,
        subject: str,
        html: str,
        text: str,
        idempotency_key: str,
        headers: dict[str, str] | None = None,
        tags: list[dict[str, str]] | None = None,
    ) -> str:
        settings = get_settings()
        if (
            settings.demo_account_enabled
            and to.strip().lower() == settings.demo_account_email.strip().lower()
        ):
            # The demo account's address may belong to a real person: it never gets email.
            return f"demo-suppressed:{idempotency_key}"
        if not settings.brevo_api_key:
            # Local development without a key: nothing is sent; registration still succeeds.
            logger.warning(
                "BREVO_API_KEY is not set; skipped email %r (%s)", subject, idempotency_key
            )
            return DEVELOPMENT_MESSAGE_ID

        payload = {
            "sender": parse_sender(settings.email_from),
            "to": [{"email": to}],
            "subject": subject,
            "htmlContent": html,
            "textContent": text,
            # Brevo has no idempotency header; the id is kept on the message for tracing.
            # Duplicates are prevented before sending by the notifications event key.
            "headers": {"X-PaySplit-Notification-Id": idempotency_key, **(headers or {})},
        }
        if tags:
            payload["tags"] = [tag["value"] for tag in tags]
        request = Request(
            BREVO_SEND_URL,
            method="POST",
            data=json.dumps(payload).encode(),
            headers={
                "api-key": settings.brevo_api_key,
                "accept": "application/json",
                "content-type": "application/json",
            },
        )
        try:
            with urlopen(request, timeout=self.timeout) as response:
                body = json.loads(response.read() or b"{}")
        except HTTPError as error:
            raise _delivery_error(error) from None
        except (URLError, TimeoutError) as error:
            raise EmailDeliveryError(f"Could not reach Brevo: {error}") from None
        return str(body.get("messageId", "queued"))


def _delivery_error(error: HTTPError) -> EmailDeliveryError:
    """Brevo errors look like {"code": "unauthorized", "message": "Key not found"}."""
    code = message = None
    try:
        body = json.loads(error.read() or b"{}")
        code, message = body.get("code"), body.get("message")
    except (ValueError, AttributeError):
        pass
    detail = message or error.reason or "request failed"
    return EmailDeliveryError(
        f"Brevo rejected the email ({error.code}): {detail}", error.code, code
    )
