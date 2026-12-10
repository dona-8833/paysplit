"""Provider webhooks.

POST /api/v1/webhooks/didit (https://docs.didit.me/integration/webhooks):
1. Verify the signature over the raw body, then the signed body timestamp (didit_webhook.verify).
2. Record the event once: the unique (provider, external_id) row is the atomic, durable dedupe.
3. Reply 200 at once (Didit waits 5 s), then process in the background: the decision is re-fetched
   from Didit's API, never taken from the webhook body, so order and content can't mislead us.

Bodies are never logged: they hold names and ID data. Failures log the event id and error type only.
"""

import logging
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from sqlalchemy import Connection, Engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.session import get_db
from app.modules.kyc import service as provider_service
from app.modules.kyc.models import KycVerification, WebhookEvent
from app.modules.kyc.service import apply_decision
from app.modules.salary_account import service as salary_service
from app.modules.users.models import User

logger = logging.getLogger(__name__)

router = APIRouter()

PROVIDER = "didit"

#: Session events that can change a verification. Others (entity, transaction, activity) are
#: recorded and acknowledged so Didit stops retrying, but not acted on.
SESSION_EVENTS = {"status.updated", "data.updated"}

#: Envelope fields kept for debugging: identifiers and state, no personal data.
SAFE_FIELDS = ("event_id", "webhook_type", "session_id", "status", "created_at", "timestamp")


def dedupe_key(payload: dict[str, object]) -> str:
    """Didit's event_id, else the documented fallback session_id + status + webhook_type."""
    event_id = payload.get("event_id")
    if event_id:
        return str(event_id)
    parts = (payload.get("session_id"), payload.get("status"), payload.get("webhook_type"))
    return ":".join("" if part is None else str(part) for part in parts)


@router.post("/didit")
async def didit_webhook(
    request: Request, background: BackgroundTasks, session: Session = Depends(get_db)
) -> dict[str, str]:
    raw = await request.body()
    headers = {key.lower(): value for key, value in request.headers.items()}
    provider = provider_service.provider()
    if not await provider.verify_webhook(headers, raw, datetime.now(UTC)):
        logger.warning(
            "Didit webhook rejected: bad signature or stale timestamp (headers: %s, %d bytes)",
            sorted(name for name in headers if name.startswith("x-signature")),
            len(raw),
        )
        raise AppError("INVALID_WEBHOOK_SIGNATURE", "Invalid webhook signature.", 401)

    payload = provider.parse_webhook(raw)
    key = dedupe_key(payload)
    if not key.strip(":"):
        raise AppError("INVALID_WEBHOOK", "Invalid webhook payload.", 400)

    event = WebhookEvent(
        provider=PROVIDER,
        external_id=key,
        event_type=str(payload.get("webhook_type") or ""),
        signature_ok=True,
        payload_redacted={field: payload.get(field) for field in SAFE_FIELDS},
        status="received",
    )
    session.add(event)
    try:
        session.commit()
    except IntegrityError:
        # Already recorded (a retry, or two deliveries at once): acknowledge, do nothing.
        session.rollback()
        return {"status": "duplicate"}

    if event.event_type in SESSION_EVENTS and payload.get("session_id"):
        background.add_task(process_event, session.get_bind(), event.id)
    else:
        event.status = "ignored"
        event.processed_at = datetime.now(UTC)
        session.commit()
    return {"status": "accepted"}


async def process_event(bind: Engine | Connection, event_id: UUID) -> None:
    """Apply a recorded session event: re-fetch the decision from Didit, update the verification."""
    with Session(bind=bind) as session:
        event = session.get(WebhookEvent, event_id)
        if event is None:
            return
        event.attempts += 1
        session_id = str(event.payload_redacted.get("session_id") or "")
        verification = session.scalar(
            select(KycVerification).where(KycVerification.provider_session_id == session_id)
        )
        try:
            if verification is None:
                event.status = "ignored"
            else:
                decision = await provider_service.provider().get_decision(session_id)
                apply_decision(session, verification, decision, "webhook", event.external_id)
                event.status = "processed"
            event.last_error = None
        except Exception as error:  # noqa: BLE001 - recorded on the event; the status sync recovers
            session.rollback()
            event = session.get(WebhookEvent, event_id)
            if event is None:
                return
            event.attempts += 1
            event.status = "failed"
            event.last_error = type(error).__name__
            logger.warning("Didit webhook %s failed: %s", event_id, type(error).__name__)
        event.processed_at = datetime.now(UTC)
        session.commit()
        # Approval queues the salary account; open it now that the approval is saved.
        if verification is not None and verification.overall_status == "approved":
            user = session.get(User, verification.user_id)
            if user is not None:
                await salary_service.start_queued(session, user)
