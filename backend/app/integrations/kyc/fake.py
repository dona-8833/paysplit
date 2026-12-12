import json
from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.core.config import get_settings
from app.integrations.kyc import didit_webhook
from app.integrations.kyc.base import NormalizedDecision, ProviderSession


class FakeKycProvider:
    def __init__(self) -> None:
        self.sessions: dict[str, NormalizedDecision] = {}
        self.counter = 0
        #: What the last session was asked to expect (tests only; the fake keeps nothing else).
        self.last_expected_id: tuple[str, str] | None = None

    async def create_session(
        self,
        user_id: UUID,
        workflow_id: str,
        expected_first_name: str,
        expected_last_name: str,
        callback_url: str,
        expected_id: tuple[str, str] | None = None,
    ) -> ProviderSession:
        self.counter += 1
        self.last_expected_id = expected_id
        session_id = f"fake-{uuid4()}"
        self.sessions[session_id] = NormalizedDecision(
            "Not Started", "not_started", "not_started", "unknown", None, None, datetime.now(UTC)
        )
        return ProviderSession(session_id, f"https://fake.didit/{session_id}", "Not Started")

    async def get_decision(self, session_id: str) -> NormalizedDecision:
        return self.sessions[session_id]

    def set_status(
        self, session_id: str, status: str, identity: str = "passed", liveness: str = "passed"
    ) -> None:
        self.sessions[session_id] = NormalizedDecision(
            status, identity, liveness, "unknown", None, None, datetime.now(UTC)
        )

    async def verify_webhook(self, headers: dict[str, str], raw_body: bytes, now: datetime) -> bool:
        secret = get_settings().didit_webhook_secret or "fake-webhook-secret"
        return didit_webhook.verify(headers, raw_body, [secret], now)

    def parse_webhook(self, raw_body: bytes) -> dict[str, object]:
        body = json.loads(raw_body)
        return {
            key: body.get(key)
            for key in (
                "event_id",
                "webhook_type",
                "session_id",
                "status",
                "vendor_data",
                "created_at",
                "timestamp",
            )
        }

    def sign_webhook(
        self, payload: dict[str, object], secret: str = "fake-webhook-secret"
    ) -> dict[str, str]:
        """Didit-style signature headers for `payload`; send `didit_webhook.raw_body(payload)`."""
        return didit_webhook.sign(payload, secret)

    def map_status(self, status_raw: str) -> str:
        return {
            "Approved": "approved",
            "Declined": "rejected",
            "In Review": "pending_review",
            "Resubmitted": "action_required",
            "Abandoned": "action_required",
            "Expired": "action_required",
            "Kyc Expired": "reverification_required",
        }.get(status_raw, "in_progress")
