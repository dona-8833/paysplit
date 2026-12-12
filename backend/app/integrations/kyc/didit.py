import json
from datetime import UTC, datetime
from uuid import UUID

import httpx

from app.core.config import get_settings
from app.integrations.kyc import didit_webhook
from app.integrations.kyc.base import (
    NormalizedDecision,
    ProviderError,
    ProviderSession,
    ProviderTimeout,
)


class DiditKycProvider:
    def __init__(self) -> None:
        self.settings = get_settings()

    async def create_session(
        self,
        user_id: UUID,
        workflow_id: str,
        expected_first_name: str,
        expected_last_name: str,
        callback_url: str,
        expected_id: tuple[str, str] | None = None,
    ) -> ProviderSession:
        payload = {
            "workflow_id": workflow_id,
            "vendor_data": str(user_id),
            "callback": callback_url,
            "metadata": {"user_id": str(user_id)},
            "language": "en",
            "expected_details": {
                "first_name": expected_first_name,
                "last_name": expected_last_name,
            },
        }
        if expected_id:
            # The BVN/NIN the user typed in PaySplit; Didit compares it with what it verifies.
            id_type, number = expected_id
            details = payload["expected_details"]
            assert isinstance(details, dict)
            details["identification_number"] = number
            details["identification_number_type"] = id_type
        try:
            async with httpx.AsyncClient(
                base_url=self.settings.didit_base_url, timeout=httpx.Timeout(10.0, connect=5.0)
            ) as client:
                response = await client.post(
                    "/v3/session/", headers={"x-api-key": self.settings.didit_api_key}, json=payload
                )
                response.raise_for_status()
        except httpx.TimeoutException as error:
            raise ProviderTimeout("Didit timed out") from error
        except httpx.HTTPStatusError as error:
            raise ProviderError(f"Didit session creation failed: {_describe(error)}") from error
        except httpx.HTTPError as error:
            raise ProviderError(f"Didit session creation failed: {type(error).__name__}") from error
        body = response.json()
        return ProviderSession(
            str(body["session_id"]), str(body["url"]), str(body.get("status", "Not Started"))
        )

    async def get_decision(self, session_id: str) -> NormalizedDecision:
        try:
            async with httpx.AsyncClient(
                base_url=self.settings.didit_base_url, timeout=httpx.Timeout(10.0, connect=5.0)
            ) as client:
                response = await client.get(
                    f"/v3/session/{session_id}/decision/",
                    headers={"x-api-key": self.settings.didit_api_key},
                )
                response.raise_for_status()
        except httpx.TimeoutException as error:
            raise ProviderTimeout("Didit timed out") from error
        except httpx.HTTPStatusError as error:
            raise ProviderError(f"Didit decision lookup failed: {_describe(error)}") from error
        except httpx.HTTPError as error:
            raise ProviderError(f"Didit decision lookup failed: {type(error).__name__}") from error
        return self._decision(response.json())

    async def verify_webhook(self, headers: dict[str, str], raw_body: bytes, now: datetime) -> bool:
        secrets = [self.settings.didit_webhook_secret, self.settings.didit_webhook_secret_previous]
        return didit_webhook.verify(headers, raw_body, secrets, now)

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

    def map_status(self, status_raw: str) -> str:
        return {
            "Not Started": "in_progress",
            "In Progress": "in_progress",
            "In Review": "pending_review",
            "Declined": "rejected",
            "Resubmitted": "action_required",
            "Abandoned": "action_required",
            "Expired": "action_required",
            "Kyc Expired": "reverification_required",
            "Awaiting User": "in_progress",
        }.get(status_raw, "pending_review")

    def _decision(self, body: dict[str, object]) -> NormalizedDecision:
        return normalize_decision(body)


def _describe(error: httpx.HTTPStatusError) -> str:
    """HTTP status plus Didit's short error detail (e.g. a 403 permission message) for the logs.

    Only the `detail`/`message` field is kept, truncated: error bodies don't echo the request, but
    nothing else from them is logged either.
    """
    detail = ""
    try:
        body = error.response.json()
        if isinstance(body, dict):
            detail = str(body.get("detail") or body.get("message") or body.get("error") or "")
    except ValueError:
        pass
    return f"HTTP {error.response.status_code} {detail[:200]}".strip()


#: Per-feature statuses in a V3 decision, mapped to our part statuses.
_FEATURE_STATUSES = {
    "approved": "passed",
    "declined": "failed",
    "in review": "pending_review",
    "not finished": "in_progress",
    "in progress": "in_progress",
    "not started": "not_started",
}

#: Where an identity check reports: document scan, government database (BVN/NIN), NFC chip.
_IDENTITY_FEATURES = ("id_verifications", "database_validations", "nfc_verifications")
#: Where the "is this the same, live person" checks report.
_LIVENESS_FEATURES = ("liveness_checks", "face_matches")

#: Keys that may hold the ID number in id_verifications[] or database_validations[].screened_data.
_ID_NUMBER_KEYS = ("personal_number", "document_number", "id_number", "bvn", "nin")


def _items(body: dict[str, object], features: tuple[str, ...]) -> list[dict[str, object]]:
    found: list[dict[str, object]] = []
    for feature in features:
        value = body.get(feature)
        if isinstance(value, list):
            found.extend(item for item in value if isinstance(item, dict))
    return found


def _part_status(items: list[dict[str, object]]) -> str:
    """Combine every instance of a check: a failure fails, a review waits, all approved pass."""
    if not items:
        return "not_started"
    statuses = [
        _FEATURE_STATUSES.get(str(item.get("status", "")).lower(), "in_progress") for item in items
    ]
    for status in ("failed", "pending_review", "in_progress", "not_started"):
        if status in statuses:
            return status
    return "passed"


def _id_number(identity: list[dict[str, object]]) -> str | None:
    """The verified ID number, if Didit sent one. Only its last 4 digits and an HMAC are kept."""
    for item in identity:
        sources = [item]
        screened = item.get("screened_data")
        if isinstance(screened, dict):
            sources.insert(0, screened)
        for source in sources:
            for key in _ID_NUMBER_KEYS:
                value = source.get(key)
                if isinstance(value, (str, int)) and str(value).strip():
                    return str(value).strip()
    return None


def _first_warning(items: list[dict[str, object]]) -> str | None:
    """A warning code (e.g. "LOW_FACE_MATCH_SIMILARITY") explaining a decline; no personal data."""
    for item in items:
        warnings = item.get("warnings")
        if isinstance(warnings, list):
            for warning in warnings:
                if isinstance(warning, dict) and isinstance(warning.get("risk"), str):
                    return str(warning["risk"])
    return None


def normalize_decision(body: dict[str, object]) -> NormalizedDecision:
    """Read a V3 decision (GET /v3/session/{id}/decision/ or a webhook's `decision`).

    V3 reports each feature as a plural array (a workflow may run a check more than once), so
    identity combines id_verifications[], database_validations[] and nfc_verifications[], and
    liveness combines liveness_checks[] and face_matches[]. The legacy singular keys are not read.
    """
    status = str(body.get("status", ""))
    identity = _items(body, _IDENTITY_FEATURES)
    liveness = _items(body, _LIVENESS_FEATURES)
    reason = _first_warning(identity + liveness) if status == "Declined" else None
    return NormalizedDecision(
        status,
        _part_status(identity),
        _part_status(liveness),
        "unknown",
        _id_number(identity),
        reason,
        datetime.now(UTC),
    )
