"""Provider webhooks.

POST /api/v1/webhooks/didit (https://docs.didit.me/integration/webhooks):
1. Verify the signature over the raw body, then the signed body timestamp (didit_webhook.verify).
2. Record the event once: the unique (provider, external_id) row is the atomic, durable dedupe.
3. Reply 200 at once (Didit waits 5 s), then process in the background: the decision is re-fetched
   from Didit's API, never taken from the webhook body, so order and content can't mislead us.

Bodies are never logged: they hold names and ID data. Failures log the event id and error type only.
"""

import json
import logging
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from sqlalchemy import Connection, Engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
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


# --- Paystack: money arriving in a dedicated (salary) account ----------------------------------
#
# POST /api/v1/webhooks/paystack:
# 1. Verify the signature over the raw body; refuse anything unsigned.
# 2. Record the event once (unique provider + external id).
# 3. For a credit to a dedicated account, re-verify the reference with Paystack (never trust the
#    body's amount), then book it as a confirmed salary payment and split it
#    (salary_account.inbound).
# A failure is kept on the event ("failed") and retried from the admin pay-in's Check action.
# Account numbers are never logged or stored on the event: only the matched salary account's id.

PAYSTACK = "paystack"


def _sender_masked(number: object) -> str | None:
    digits = "".join(ch for ch in str(number or "") if ch.isdigit())
    return f"******{digits[-4:]}" if len(digits) >= 4 else None


@router.post("/paystack")
async def paystack_webhook(request: Request, session: Session = Depends(get_db)) -> dict[str, str]:
    from app.integrations.payments.paystack import PaystackProvider
    from app.modules.salary_account.models import SalaryAccount

    raw = await request.body()
    headers = {key.lower(): value for key, value in request.headers.items()}
    if get_settings().payments_provider != PAYSTACK:
        raise AppError("NOT_FOUND", "Not found.", 404)
    provider = PaystackProvider()
    if not provider.verify_signature(headers, raw):
        logger.warning("Paystack webhook rejected: bad signature (%d bytes)", len(raw))
        raise AppError("INVALID_WEBHOOK_SIGNATURE", "Invalid webhook signature.", 401)
    try:
        parsed = provider.parse_event(raw)
        body = json.loads(raw)
    except (ValueError, AttributeError):
        raise AppError("INVALID_WEBHOOK", "Invalid webhook payload.", 400) from None
    data = body.get("data") or {}
    auth = data.get("authorization") or {}
    redacted: dict[str, object] = {"type": parsed.get("type"), "event": body.get("event")}
    if parsed.get("type") == "InboundCredit":
        receiver = str(parsed.get("receiver_account_number") or "")
        account = (
            session.scalar(select(SalaryAccount).where(SalaryAccount.account_number == receiver))
            if receiver
            else None
        )
        redacted.update(
            {
                "reference": parsed.get("reference"),
                "salary_account_id": str(account.id) if account else None,
                "sender_name": auth.get("sender_name") or parsed.get("sender_name"),
                "sender_account_masked": _sender_masked(auth.get("sender_bank_account_number")),
                "narration": auth.get("narration") or parsed.get("narration"),
            }
        )
    if parsed.get("type") == "TransferUpdate":
        redacted["reference"] = parsed.get("reference")
    event = WebhookEvent(
        provider=PAYSTACK,
        external_id=str(parsed.get("external_event_id") or ""),
        event_type=str(body.get("event") or ""),
        signature_ok=True,
        payload_redacted=redacted,
        status="received",
    )
    session.add(event)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        return {"status": "duplicate"}
    if parsed.get("type") == "TransferUpdate" and get_settings().payouts_mode == "provider":
        await process_paystack_transfer(session, event)
        return {"status": "accepted"}
    if parsed.get("type") != "InboundCredit":
        event.status = "ignored"
        event.processed_at = datetime.now(UTC)
        session.commit()
        return {"status": "accepted"}
    await process_paystack_credit(session, event)
    return {"status": "accepted"}


async def process_paystack_transfer(session: Session, event: WebhookEvent) -> None:
    """A payout changed state at Paystack (PAYOUTS_MODE=provider). The webhook's own status is
    not trusted: `payouts.advance` re-reads the transfer from Paystack. Commits; never raises."""
    from app.modules.payouts import service as payouts

    event_id = event.id
    reference = str(event.payload_redacted.get("reference") or "")
    event.attempts += 1
    try:
        transfer = payouts.by_reference(session, reference) if reference else None
        if transfer is None:
            event.status, event.last_error = "ignored", "UNKNOWN_TRANSFER"
        else:
            was = transfer.status
            transfer_id = transfer.id
            session.commit()
            now_status = await payouts.advance(session, transfer_id)
            if was != "pending" and str(event.event_type) == "transfer.success":
                # Already returned to the customer, yet Paystack says it was paid: needs a person.
                logger.error("Payout %s reported paid after it was closed as %s", transfer_id, was)
            event = session.get(WebhookEvent, event_id) or event
            event.status, event.last_error = "processed", None
            logger.info("Payout %s is %s", transfer_id, now_status)
    except Exception as error:  # noqa: BLE001 - kept on the event; the retry job re-checks it
        session.rollback()
        fresh = session.get(WebhookEvent, event_id)
        if fresh is None:
            return
        event = fresh
        event.status, event.last_error = "failed", type(error).__name__
        logger.warning("Paystack transfer webhook %s failed: %s", event_id, type(error).__name__)
    event.processed_at = datetime.now(UTC)
    session.commit()


def _park_unmatched(
    session: Session,
    event: WebhookEvent,
    reference: str,
    receiver: str,
    amount_minor: int,
    reason: str,
) -> None:
    """Keep a verified credit we can't book for reconciliation: it is never silently dropped
    (docs/ledger-design.md). Nothing is booked to the ledger here. A reference is parked once."""
    from app.modules.salary_account.models import UnmatchedCredit

    parked = session.scalar(
        select(UnmatchedCredit.id).where(UnmatchedCredit.provider_reference == reference)
    )
    if parked is None:
        session.add(
            UnmatchedCredit(
                provider=PAYSTACK,
                provider_reference=reference,
                receiver_account_number=receiver,
                amount_minor=amount_minor,
                payload_redacted={"webhook_event_id": str(event.id), "reason": reason},
            )
        )
    event.status = "unmatched"
    event.last_error = reason
    # The event id and reason only: never the account number.
    logger.warning("Paystack credit %s kept for reconciliation: %s", event.id, reason)


async def process_paystack_credit(session: Session, event: WebhookEvent) -> None:
    """Verify a recorded credit with Paystack and book it. Commits; never raises."""
    from app.integrations.payments.paystack import PaystackProvider
    from app.modules.salary_account import inbound
    from app.modules.salary_account.models import SalaryAccount

    payload = event.payload_redacted
    event_id = event.id
    event.attempts += 1
    try:
        account_id = payload.get("salary_account_id")
        account = session.get(SalaryAccount, UUID(str(account_id))) if account_id else None
        reference = str(payload.get("reference") or "")
        if not reference:
            event.status = "ignored"
        else:
            verified = await PaystackProvider().verify_inbound(reference)
            amount = verified.get("amount_minor")
            receiver = str(verified.get("receiver_account_number") or "")
            if not verified.get("is_available") or not isinstance(amount, int) or amount <= 0:
                event.status = "ignored"
                event.last_error = "NOT_SUCCESSFUL"
            elif account is None:
                # Paystack confirms the money arrived, but no salary account matches the number.
                _park_unmatched(session, event, reference, receiver, amount, "NO_MATCHING_ACCOUNT")
            elif receiver not in {"", account.account_number or ""}:
                _park_unmatched(session, event, reference, receiver, amount, "ACCOUNT_MISMATCH")
            else:
                paid_at = verified.get("paid_at")
                inbound.ingest(
                    session,
                    account,
                    inbound.InboundCredit(
                        provider=PAYSTACK,
                        reference=reference,
                        amount_minor=amount,
                        sender_name=str(payload.get("sender_name") or "") or None,
                        sender_account_masked=str(payload.get("sender_account_masked") or "")
                        or None,
                        narration=str(payload.get("narration") or "") or None,
                        paid_at=datetime.fromisoformat(str(paid_at).replace("Z", "+00:00"))
                        if paid_at
                        else None,
                    ),
                )
                event.status = "processed"
                event.last_error = None
    except Exception as error:  # noqa: BLE001 - kept on the event; Check retries it
        session.rollback()
        fresh = session.get(WebhookEvent, event_id)
        if fresh is None:
            return
        event = fresh
        event.attempts += 1
        event.status = "failed"
        event.last_error = type(error).__name__
        logger.warning("Paystack webhook %s failed: %s", event_id, type(error).__name__)
    event.processed_at = datetime.now(UTC)
    session.commit()
