import hashlib
import hmac
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.security import utc_now
from app.integrations.kyc.base import KycProvider, NormalizedDecision, ProviderError
from app.integrations.kyc.didit import DiditKycProvider
from app.integrations.kyc.fake import FakeKycProvider
from app.modules.audit.service import record
from app.modules.demo import service as demo
from app.modules.kyc.jurisdictions import enabled_jurisdiction
from app.modules.kyc.models import KycEvent, KycVerification
from app.modules.kyc.state import (
    SUPERSEDED,
    NextActionCode,
    can_transition,
    map_provider_status,
)
from app.modules.notifications.service import notify
from app.modules.users.models import User

_fake = FakeKycProvider()


#: The verification-result email's message for each final outcome.
RESULT_EMAILS = {
    "approved": "Your identity is verified. We're opening your salary account now.",
    "rejected": "We couldn't verify your identity. Sign in to PaySplit to try again.",
}


def _aware(moment: datetime) -> datetime:
    """Stored times are UTC; some drivers (SQLite) return them without a timezone."""
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def provider() -> KycProvider:
    return _fake if get_settings().kyc_provider == "fake" else DiditKycProvider()


def workflow_for(country: str, method: str) -> str:
    jurisdiction = enabled_jurisdiction(country)
    method_config = (
        next((item for item in jurisdiction.methods if item.key == method), None)
        if jurisdiction
        else None
    )
    if not method_config:
        raise AppError(
            "VALIDATION_ERROR",
            "Unsupported verification method.",
            422,
            {"method": "Unsupported verification method."},
        )
    return method_config.workflow_setting


DUPLICATE_IDENTITY = "DUPLICATE_IDENTITY"
#: What the user reads for a reason code we set ourselves.
REASON_MESSAGES = {
    DUPLICATE_IDENTITY: (
        "This ID is already verified on another PaySplit account. "
        "Contact support and we'll sort it out."
    ),
}


def _blocks_duplicates(settings: Settings) -> bool:
    if settings.kyc_block_duplicate_identity is not None:
        return settings.kyc_block_duplicate_identity
    return settings.environment.lower() == "production"


def status_out(verification: KycVerification | None) -> dict[str, object]:
    if verification is None:
        return {
            "overall_status": "not_started",
            "identity_status": "not_started",
            "liveness_status": "not_started",
            "method": None,
            "id_masked": None,
            "next_action": {
                "code": "START_VERIFICATION",
                "message": "Start identity verification.",
                "step": "identity",
            },
            "reason": None,
            "can_start_new": True,
            "updated_at": None,
        }
    action = verification.next_action_code or "START_VERIFICATION"
    reason = REASON_MESSAGES.get(verification.reason or "", verification.reason)
    return {
        "overall_status": verification.overall_status,
        "identity_status": verification.identity_status,
        "liveness_status": verification.liveness_status,
        "method": verification.method,
        "id_masked": f"*******{verification.id_last4}" if verification.id_last4 else None,
        "next_action": {"code": action, "message": reason, "step": "identity"},
        "reason": reason,
        "can_start_new": verification.overall_status
        in {"not_started", "rejected", "action_required", "reverification_required"},
        "updated_at": verification.updated_at,
    }


def apply_decision(
    session: Session,
    verification: KycVerification,
    decision: NormalizedDecision,
    source: str,
    event_id: str | None = None,
) -> KycVerification:
    result = map_provider_status(
        decision.status_raw, decision.identity_status_raw, decision.liveness_status_raw
    )
    old = verification.overall_status
    if (
        verification.provider_updated_at
        and decision.updated_at
        and _aware(decision.updated_at) <= _aware(verification.provider_updated_at)
    ):
        session.add(
            KycEvent(
                verification_id=verification.id,
                from_overall=old,
                to_overall=old,
                provider_status=decision.status_raw,
                source="ignored",
                provider_event_id=event_id,
            )
        )
        session.flush()
        return verification
    if not can_transition(old, result.overall_status):
        session.add(
            KycEvent(
                verification_id=verification.id,
                from_overall=old,
                to_overall=old,
                provider_status=decision.status_raw,
                source="ignored",
                provider_event_id=event_id,
            )
        )
        session.flush()
        return verification
    verification.provider_status = decision.status_raw
    verification.identity_status = result.identity_status
    verification.liveness_status = result.liveness_status
    verification.name_match = decision.name_match
    verification.reason = decision.reason_raw or result.reason
    verification.next_action_code = result.next_action.value
    verification.overall_status = result.overall_status
    verification.provider_updated_at = decision.updated_at or utc_now()
    verification.last_checked_at = utc_now()
    if decision.id_number:
        settings = get_settings()
        verification.id_last4 = decision.id_number[-4:]
        verification.id_hmac = hmac.new(
            settings.identity_hmac_key.encode(),
            f"{verification.method}:{decision.id_number}".encode(),
            hashlib.sha256,
        ).hexdigest()
        # No autoflush: the row may already read "approved" with this fingerprint (unique index).
        with session.no_autoflush:
            collision = session.scalar(
                select(KycVerification.id).where(
                    KycVerification.method == verification.method,
                    KycVerification.id_hmac == verification.id_hmac,
                    KycVerification.overall_status == "approved",
                    KycVerification.id != verification.id,
                )
            )
        if collision and _blocks_duplicates(settings):
            verification.overall_status = "pending_review"
            verification.reason = DUPLICATE_IDENTITY
            verification.next_action_code = NextActionCode.CONTACT_SUPPORT.value
        elif collision:
            # Sandbox: test numbers are shared by every test account. Approve without keeping the
            # number's fingerprint, which the database allows on one approved verification only.
            verification.id_hmac = None
    # From here on, what was stored (a duplicate ID holds an approval for review).
    new_status = verification.overall_status
    if new_status == "approved":
        verification.approved_at = utc_now()
    session.add(
        KycEvent(
            verification_id=verification.id,
            from_overall=old,
            to_overall=new_status,
            from_identity=None,
            to_identity=result.identity_status,
            from_liveness=None,
            to_liveness=result.liveness_status,
            provider_status=decision.status_raw,
            source=source,
            provider_event_id=event_id,
        )
    )
    user = session.get(User, verification.user_id)
    if user:
        user.kyc_status = new_status
        if new_status == "approved":
            from app.modules.salary_account import service as salary_service

            # The salary account is created automatically once ID verification is approved.
            salary_service.queue(session, user)
        if new_status != old and new_status in RESULT_EMAILS:
            # Once per verification and outcome (the event key is unique); no ID details in it.
            notify(
                session,
                user,
                "kyc_result",
                f"kyc_result:{verification.id}:{new_status}",
                {"heading": RESULT_EMAILS[new_status]},
            )
    record(
        session,
        "kyc.status_changed",
        verification.user_id,
        metadata={"from": old, "to": new_status, "source": source},
    )
    session.flush()
    return verification


#: Statuses that count as an open verification (at most one per user, see uq_kyc_open_user).
OPEN_STATUSES = ("in_progress", "pending_review", "action_required")

#: Next actions that mean "go back to the same session".
REUSE_ACTIONS = {"CONTINUE_VERIFICATION", "RESUME_VERIFICATION"}

#: Provider statuses where the user hasn't begun the session yet.
UNSTARTED_PROVIDER_STATUSES = {None, "", "Not Started"}

#: Methods whose number can be typed in PaySplit, and Didit's name for each.
ID_NUMBER_TYPES = {"bvn": "BVN", "nin": "NIN"}

#: An unstarted session older than this gets a fresh link instead. It may predate a workflow change
#: (Didit then shows "This check is not ready yet" for good), and starting over costs the user
#: nothing.
UNSTARTED_REUSE_WINDOW = timedelta(minutes=30)


def _started(row: KycVerification) -> bool:
    return row.provider_status not in UNSTARTED_PROVIDER_STATUSES


def _same_method(row: KycVerification, method: str, offered: set[str]) -> bool:
    """Same method, or one the country no longer offers (e.g. the old single "document" method):
    such a verification is continued under the current method, never blocked."""
    return row.method == method or row.method not in offered


def _reusable(row: KycVerification, method: str, workflow: str, offered: set[str]) -> bool:
    """Whether the open session's link is still the right one to send the user back to."""
    if row.overall_status not in ("in_progress", "action_required"):
        return False
    if not _same_method(row, method, offered):
        return False
    if row.workflow_id != workflow or not row.provider_session_url:
        return False
    if (row.next_action_code or "CONTINUE_VERIFICATION") not in REUSE_ACTIONS:
        return False
    if not _started(row) and row.created_at is not None:
        return _aware(utc_now()) - _aware(row.created_at) < UNSTARTED_REUSE_WINDOW
    return True


async def _refresh(session: Session, row: KycVerification) -> KycVerification:
    """Best effort: bring the open row up to date with the provider before deciding on it."""
    try:
        decision = await provider().get_decision(row.provider_session_id or "")
    except (ProviderError, LookupError):
        return row
    return apply_decision(session, row, decision, "poll")


def _supersede(session: Session, row: KycVerification) -> None:
    old = row.overall_status
    row.overall_status = SUPERSEDED
    row.next_action_code = None
    row.reason = row.reason or "Replaced by a new verification session."
    session.add(
        KycEvent(
            verification_id=row.id,
            from_overall=old,
            to_overall=SUPERSEDED,
            provider_status=row.provider_status,
            source="superseded",
        )
    )
    record(session, "kyc.superseded", row.user_id, metadata={"from": old})
    # Close the old row before the new one is inserted (one open verification per user).
    session.flush()


def _adopt(
    session: Session,
    row: KycVerification,
    open_row: KycVerification | None,
    user: User,
    method: str,
    workflow: str,
    url: str,
    provider_status: str,
) -> KycVerification:
    """Reuse the row for a session the provider returned again (it reuses a user's active session).

    The row becomes the user's one open verification: another open row is superseded, and a row we
    had superseded is reopened, since the provider says its session is still alive.
    """
    if row.user_id != user.id:
        raise ProviderError("Provider returned a session that belongs to another user")
    if open_row is not None and open_row.id != row.id:
        _supersede(session, open_row)
    old = row.overall_status
    row.method = method
    row.workflow_id = workflow
    row.provider_session_url = url
    row.provider_status = provider_status
    if old not in OPEN_STATUSES:
        row.overall_status = "in_progress"
        row.next_action_code = "CONTINUE_VERIFICATION"
        row.reason = None
        session.add(
            KycEvent(
                verification_id=row.id,
                from_overall=old,
                to_overall="in_progress",
                provider_status=provider_status,
                source="reopened",
            )
        )
    session.flush()
    return row


async def create(
    session: Session, user: User, method: str, id_number: str | None = None
) -> KycVerification:
    """Start a verification, or hand back the open one when its link is still good.

    An open session is first refreshed from the provider. It is reused only while the user can still
    finish it (same method and workflow, in progress or resubmission requested, and not an untouched
    link older than UNSTARTED_REUSE_WINDOW). A session in review blocks a new one, and so does one
    the user is part-way through with another method. Anything else (abandoned, expired, stale) is
    superseded by a fresh session, so nobody is stuck with a dead link.
    """
    workflow = workflow_for(user.country_code or "", method)
    if id_number is not None and method not in ID_NUMBER_TYPES:
        raise AppError(
            "VALIDATION_ERROR",
            "Only a BVN or NIN can be entered here.",
            422,
            {"id_number": "Only a BVN or NIN can be entered here."},
        )
    jurisdiction = enabled_jurisdiction(user.country_code or "")
    offered = {item.key for item in jurisdiction.methods} if jurisdiction else set()
    open_row = session.scalar(
        select(KycVerification).where(
            KycVerification.user_id == user.id,
            KycVerification.overall_status.in_(OPEN_STATUSES),
        )
    )
    if open_row:
        open_row = await _refresh(session, open_row)
    if open_row and open_row.overall_status in OPEN_STATUSES:
        if open_row.overall_status == "pending_review":
            raise AppError(
                "VERIFICATION_IN_PROGRESS",
                "Your verification is being reviewed.",
                409,
                details={"next_action": "WAIT_FOR_REVIEW"},
            )
        if _reusable(open_row, method, workflow, offered):
            open_row.method = method
            session.flush()
            return open_row
        if not _same_method(open_row, method, offered) and _started(open_row):
            raise AppError(
                "VERIFICATION_IN_PROGRESS",
                "Another verification is already in progress.",
                409,
                details={"next_action": open_row.next_action_code or "CONTINUE_VERIFICATION"},
            )
    else:
        open_row = None
    approved = session.scalar(
        select(KycVerification.id).where(
            KycVerification.user_id == user.id, KycVerification.overall_status == "approved"
        )
    )
    if approved:
        raise AppError("ALREADY_APPROVED", "Your identity is already verified.", 409)
    if demo.is_demo(user):
        if open_row:
            _supersede(session, open_row)
        row = KycVerification(
            user_id=user.id,
            country_code=user.country_code or "",
            method=method,
            provider=demo.DEMO_PROVIDER,
            provider_session_id=f"demo-{uuid4()}",
            provider_session_url="",
            workflow_id=workflow,
            provider_status="Not Started",
            overall_status="in_progress",
            next_action_code="CONTINUE_VERIFICATION",
        )
        session.add(row)
        session.flush()
        return apply_decision(session, row, demo.approved_decision(), "demo")
    if not workflow and get_settings().kyc_provider == "didit":
        raise AppError(
            "KYC_PROVIDER_MISCONFIGURED", "Verification is temporarily unavailable.", 503
        )
    count = (
        session.scalar(
            select(func.count())
            .select_from(KycVerification)
            .where(
                KycVerification.user_id == user.id,
                KycVerification.created_at >= utc_now() - timedelta(hours=24),
            )
        )
        or 0
    )
    if count >= get_settings().kyc_max_sessions_per_day:
        raise AppError(
            "KYC_RATE_LIMITED", "You have reached the verification limit. Try again later.", 429
        )
    # The typed BVN/NIN goes only to Didit, as the number it should find; it's never stored.
    # Only to a database-validation workflow: a document scan would hold the mismatch for review.
    send = get_settings().didit_send_id_number
    expected = {"expected_id": (ID_NUMBER_TYPES[method], id_number)} if id_number and send else {}
    created = await provider().create_session(
        user.id,
        workflow,
        user.first_name,
        user.last_name,
        get_settings().kyc_return_url,
        **expected,
    )
    known = session.scalar(
        select(KycVerification).where(
            KycVerification.provider == get_settings().kyc_provider,
            KycVerification.provider_session_id == created.session_id,
        )
    )
    if known is not None:
        # Didit hands back the user's still-active session instead of a new one: keep its row.
        return _adopt(
            session, known, open_row, user, method, workflow, created.url, created.status_raw
        )
    if open_row:
        _supersede(session, open_row)
    row = KycVerification(
        user_id=user.id,
        country_code=user.country_code or "",
        method=method,
        provider=get_settings().kyc_provider,
        provider_session_id=created.session_id,
        provider_session_url=created.url,
        workflow_id=workflow,
        provider_status=created.status_raw,
        overall_status="in_progress",
        next_action_code="CONTINUE_VERIFICATION",
    )
    session.add(row)
    session.flush()
    return row


async def sync(session: Session, verification: KycVerification) -> KycVerification:
    if verification.provider == demo.DEMO_PROVIDER:
        return verification  # decided when it was created; no provider knows it
    decision = await provider().get_decision(verification.provider_session_id or "")
    return apply_decision(session, verification, decision, "poll")


def reconcile_open_verifications() -> None:
    return None


def on_approved(user: User) -> None:
    return None


def latest(session: Session, user: User) -> KycVerification | None:
    return session.scalar(
        select(KycVerification)
        .where(KycVerification.user_id == user.id)
        .order_by(KycVerification.created_at.desc())
        .limit(1)
    )


async def recheck(session: Session, user: User) -> KycVerification | None:
    """
    "Check again": asks the provider for the latest decision on the user's newest verification,
    then makes sure an approved user has a salary account on its way (for one approved before
    the account could be queued). Commits.
    """
    from app.modules.salary_account import service as salary_service

    row = latest(session, user)
    if row is None:
        return None
    if row.overall_status in OPEN_STATUSES and row.provider_session_id:
        row = await sync(session, row)
    approved = row.overall_status == "approved"
    if approved:
        salary_service.queue(session, user)
    session.commit()
    if approved:
        await salary_service.start_queued(session, user)
    return row
