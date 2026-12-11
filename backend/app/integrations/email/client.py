"""Provider-neutral email client interface and the process-wide instance."""

from typing import Protocol


class EmailClient(Protocol):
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
        """Send one email and return the provider's message id."""
        ...


class EmailDeliveryError(Exception):
    """The provider refused or failed to accept a message."""

    def __init__(self, message: str, status: int | None = None, code: str | None = None) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


_client: EmailClient | None = None


def get_email_client() -> EmailClient:
    global _client
    if _client is None:
        from app.integrations.email.brevo_client import BrevoEmailClient

        _client = BrevoEmailClient()
    return _client


def set_email_client(client: EmailClient) -> None:
    global _client
    _client = client
