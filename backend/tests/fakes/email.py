import re
from dataclasses import dataclass, field


@dataclass
class SentEmail:
    to: str
    subject: str
    html: str
    text: str
    idempotency_key: str


@dataclass
class FakeEmailClient:
    sent: list[SentEmail] = field(default_factory=list)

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
        self.sent.append(SentEmail(to, subject, html, text, idempotency_key))
        return f"fake-{len(self.sent)}"

    def for_address(self, address: str) -> list[SentEmail]:
        return [message for message in self.sent if message.to == address]

    def latest(self, address: str) -> SentEmail:
        return self.for_address(address)[-1]

    def code_for(self, address: str) -> str:
        match = re.search(r"\b(\d{6})\b", self.latest(address).text)
        assert match is not None, "verification email should contain a six-digit code"
        return match.group(1)
