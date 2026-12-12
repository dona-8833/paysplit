from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID


class ProviderError(Exception):
    pass


class ProviderTimeout(ProviderError):
    pass


@dataclass(frozen=True)
class ProviderSession:
    session_id: str
    url: str
    status_raw: str


@dataclass(frozen=True)
class NormalizedDecision:
    status_raw: str
    identity_status_raw: str
    liveness_status_raw: str
    name_match: str
    id_number: str | None
    reason_raw: str | None
    updated_at: datetime | None


class KycProvider(Protocol):
    async def create_session(
        self,
        user_id: UUID,
        workflow_id: str,
        expected_first_name: str,
        expected_last_name: str,
        callback_url: str,
        expected_id: tuple[str, str] | None = None,
    ) -> ProviderSession: ...
    async def get_decision(self, session_id: str) -> NormalizedDecision: ...
    async def verify_webhook(
        self, headers: dict[str, str], raw_body: bytes, now: datetime
    ) -> bool: ...
    def parse_webhook(self, raw_body: bytes) -> dict[str, object]: ...
    def map_status(self, status_raw: str) -> str: ...
