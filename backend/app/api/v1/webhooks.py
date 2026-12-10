from datetime import UTC, datetime

from fastapi import APIRouter, Request
from sqlalchemy import select

from app.core.exceptions import AppError
from app.db.session import get_db
from app.modules.kyc import service as provider_service
from app.modules.kyc.models import KycVerification, WebhookEvent
from app.modules.kyc.service import apply_decision

router = APIRouter()


@router.post("/didit")
async def didit_webhook(request: Request) -> dict[str, str]:
    raw = await request.body()
    headers = {key.lower(): value for key, value in request.headers.items()}
    provider = provider_service.provider()
    if not await provider.verify_webhook(headers, raw, datetime.now(UTC)):
        raise AppError("INVALID_WEBHOOK_SIGNATURE", "Invalid webhook signature.", 401)
    payload = provider.parse_webhook(raw)
    event_id = str(payload.get("event_id") or "")
    if not event_id:
        raise AppError("INVALID_WEBHOOK", "Invalid webhook payload.", 400)
    session = next(iter(get_db()))
    try:
        existing = session.scalar(
            select(WebhookEvent).where(
                WebhookEvent.provider == "didit", WebhookEvent.external_id == event_id
            )
        )
        if existing:
            return {"status": "accepted"}
        event = WebhookEvent(
            provider="didit",
            external_id=event_id,
            event_type=str(payload.get("webhook_type") or ""),
            signature_ok=True,
            payload_redacted={
                key: payload.get(key)
                for key in ("event_id", "webhook_type", "session_id", "status", "created_at")
            },
            status="received",
        )
        session.add(event)
        session.flush()
        verification = session.scalar(
            select(KycVerification).where(
                KycVerification.provider_session_id == str(payload.get("session_id"))
            )
        )
        if verification:
            decision = await provider.get_decision(verification.provider_session_id or "")
            apply_decision(session, verification, decision, "webhook", event_id)
            event.status = "processed"
        else:
            event.status = "ignored"
        session.commit()
    finally:
        session.close()
    return {"status": "accepted"}
