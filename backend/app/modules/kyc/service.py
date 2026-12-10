import hashlib
import hmac
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import utc_now
from app.integrations.kyc.base import KycProvider, NormalizedDecision
from app.integrations.kyc.didit import DiditKycProvider
from app.integrations.kyc.fake import FakeKycProvider
from app.modules.audit.service import record
from app.modules.kyc.jurisdictions import enabled_jurisdiction
from app.modules.kyc.models import KycEvent, KycVerification
from app.modules.kyc.state import can_transition, map_provider_status
from app.modules.users.models import User

_fake = FakeKycProvider()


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
    return {
        "overall_status": verification.overall_status,
        "identity_status": verification.identity_status,
        "liveness_status": verification.liveness_status,
        "method": verification.method,
        "id_masked": f"*******{verification.id_last4}" if verification.id_last4 else None,
        "next_action": {"code": action, "message": verification.reason, "step": "identity"},
        "reason": verification.reason,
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
        and decision.updated_at <= verification.provider_updated_at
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
    verification.identity_status = decision.identity_status_raw
    verification.liveness_status = decision.liveness_status_raw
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
        collision = session.scalar(
            select(KycVerification.id).where(
                KycVerification.method == verification.method,
                KycVerification.id_hmac == verification.id_hmac,
                KycVerification.overall_status == "approved",
                KycVerification.id != verification.id,
            )
        )
        if collision:
            verification.overall_status = "pending_review"
            verification.reason = "DUPLICATE_IDENTITY"
    if result.overall_status == "approved":
        verification.approved_at = utc_now()
    session.add(
        KycEvent(
            verification_id=verification.id,
            from_overall=old,
            to_overall=result.overall_status,
            from_identity=None,
            to_identity=decision.identity_status_raw,
            from_liveness=None,
            to_liveness=decision.liveness_status_raw,
            provider_status=decision.status_raw,
            source=source,
            provider_event_id=event_id,
        )
    )
    user = session.get(User, verification.user_id)
    if user:
        user.kyc_status = result.overall_status
    record(
        session,
        "kyc.status_changed",
        verification.user_id,
        metadata={"from": old, "to": result.overall_status, "source": source},
    )
    session.flush()
    return verification


async def create(session: Session, user: User, method: str) -> KycVerification:
    open_row = session.scalar(
        select(KycVerification).where(
            KycVerification.user_id == user.id,
            KycVerification.overall_status.in_(
                ["in_progress", "pending_review", "action_required"]
            ),
        )
    )
    if open_row:
        if open_row.method == method:
            return open_row
        raise AppError(
            "VERIFICATION_IN_PROGRESS",
            "Another verification is already in progress.",
            409,
            details={"next_action": open_row.next_action_code or "CONTINUE_VERIFICATION"},
        )
    approved = session.scalar(
        select(KycVerification.id).where(
            KycVerification.user_id == user.id, KycVerification.overall_status == "approved"
        )
    )
    if approved:
        raise AppError("ALREADY_APPROVED", "Your identity is already verified.", 409)
    workflow = workflow_for(user.country_code or "", method)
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
    created = await provider().create_session(
        user.id, workflow, user.first_name, user.last_name, get_settings().kyc_return_url
    )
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
    decision = await provider().get_decision(verification.provider_session_id or "")
    return apply_decision(session, verification, decision, "poll")


def reconcile_open_verifications() -> None:
    return None


def on_approved(user: User) -> None:
    return None
