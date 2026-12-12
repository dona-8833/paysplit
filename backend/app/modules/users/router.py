"""User profile, country, phone, settings, and onboarding routes."""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import current_session_family, request_ip, require_email_verified
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.audit.models import AuditLog
from app.modules.audit.service import record
from app.modules.auth import step_up
from app.modules.auth.service import queue_security_alert
from app.modules.kyc.jurisdictions import jurisdictions
from app.modules.kyc.models import KycVerification
from app.modules.salary_account import service as salary_service
from app.modules.users import avatar, email_change, service
from app.modules.users.eligibility import onboarding
from app.modules.users.models import User
from app.modules.users.profile import normalize_profile
from app.modules.users.schemas import (
    AvatarIn,
    AvatarOut,
    CapabilityOut,
    EmailChangeConfirm,
    EmailChangeRequest,
    EmailChangeStarted,
    OnboardingOut,
    OnboardingStepOut,
    PendingEmailChangeOut,
    ProfileOut,
    ProfilePatch,
    ProfileUpdate,
    SalaryScheduleOut,
    SalaryScheduleUpdate,
    UserOut,
)

router = APIRouter(prefix="/me", tags=["users"])


NAME_LOCKED_REASON = "Your name must match your verified ID, so it can't be changed here."


def _verification_started(session: Session, user: User) -> bool:
    has_record = session.scalar(
        select(KycVerification.id).where(KycVerification.user_id == user.id).limit(1)
    )
    return has_record is not None or user.kyc_status != "not_started"


PASSWORD_EVENTS = ("auth.password_changed", "auth.password_reset")


def password_updated_at(session: Session, user: User) -> datetime:
    changed = session.scalar(
        select(func.max(AuditLog.created_at)).where(
            AuditLog.target_type == "user",
            AuditLog.target_id == user.id,
            AuditLog.action.in_(PASSWORD_EVENTS),
        )
    )
    return changed or user.created_at


def profile_out(session: Session, user: User) -> ProfileOut:
    masked = (
        f"{'*' * max(0, len(user.phone_e164) - 4)}{user.phone_e164[-4:]}"
        if user.phone_e164
        else None
    )
    started = _verification_started(session, user)
    jurisdiction = next(
        (item for item in jurisdictions() if item.country_code == user.country_code), None
    )
    change = email_change.pending(session, user)
    return ProfileOut(
        first_name=user.first_name,
        last_name=user.last_name,
        email=user.email,
        country_code=user.country_code,
        phone_e164=user.phone_e164,
        phone_masked=masked,
        profile_complete=bool(user.country_code and user.phone_e164),
        email_masked=email_change.mask_email(user.email),
        country_name=jurisdiction.name if jurisdiction else None,
        name_editable=not started,
        name_locked_reason=NAME_LOCKED_REASON if started else None,
        country_editable=not started,
        pending_email_change=PendingEmailChangeOut(
            new_email_masked=email_change.mask_email(change.new_email),
            expires_at=change.expires_at,
        )
        if change
        else None,
        password_updated_at=password_updated_at(session, user),
    )


@router.get("/avatar", response_model=AvatarOut)
def get_avatar(
    user: User = Depends(require_email_verified), session: Session = Depends(get_db)
) -> AvatarOut:
    """The profile photo, or no photo (the app shows a placeholder)."""
    row = avatar.get(session, user.id)
    if row is None:
        return AvatarOut(avatar_url=None)
    return AvatarOut(avatar_url=avatar.data_url(row), updated_at=row.updated_at)


@router.put("/avatar", response_model=AvatarOut)
def put_avatar(
    data: AvatarIn,
    request: Request,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> AvatarOut:
    limiter.check(f"avatar:user:{user.id}", 20, 3600)
    row = avatar.save(session, user.id, data.image)
    record(session, "profile.photo_changed", user.id, request_ip(request))
    session.commit()
    return AvatarOut(avatar_url=avatar.data_url(row), updated_at=row.updated_at)


@router.delete("/avatar", status_code=204)
def delete_avatar(
    request: Request,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> Response:
    if avatar.remove(session, user.id):
        record(session, "profile.photo_removed", user.id, request_ip(request))
    session.commit()
    return Response(status_code=204)


@router.get("/profile", response_model=ProfileOut)
def get_profile(
    user: User = Depends(require_email_verified), session: Session = Depends(get_db)
) -> ProfileOut:
    return profile_out(session, user)


@router.put("/profile", response_model=ProfileOut)
def update_profile(
    data: ProfileUpdate,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> ProfileOut:
    """Onboarding: sets the country and phone together."""
    country = data.country_code.upper()
    phone = normalize_profile(country, data.phone)
    if user.country_code and user.country_code != country:
        if session.scalar(select(KycVerification.id).where(KycVerification.user_id == user.id)):
            raise AppError(
                "PROFILE_COUNTRY_LOCKED",
                "Country cannot be changed after verification has started.",
                409,
            )
    user.country_code, user.phone_e164 = country, phone
    record(session, "profile.updated", user.id, metadata={"country_code": country})
    salary_service.requeue_after_profile_update(session, user)
    session.commit()
    return profile_out(session, user)


@router.patch("/profile", response_model=ProfileOut)
def patch_profile(
    data: ProfilePatch,
    request: Request,
    user: User = Depends(require_email_verified),
    step_up_token: str | None = Depends(step_up.step_up_token_header),
    session: Session = Depends(get_db),
) -> ProfileOut:
    """
    Settings: changes only the fields sent. Names lock once verification starts (they must match
    the ID); a phone change needs a step-up token because the phone is a recovery channel.
    """
    changed: list[str] = []
    names = {"first_name": data.first_name, "last_name": data.last_name}
    if any(value is not None and value != getattr(user, key) for key, value in names.items()):
        if _verification_started(session, user):
            raise AppError("PROFILE_NAME_LOCKED", NAME_LOCKED_REASON, 409)
        for key, value in names.items():
            if value is not None and value != getattr(user, key):
                setattr(user, key, value)
                changed.append(key)
    if data.phone is not None:
        if not user.country_code:
            raise AppError(
                "VALIDATION_ERROR",
                "Check the highlighted fields.",
                422,
                fields={"phone": "Choose your country first."},
            )
        phone = normalize_profile(user.country_code, data.phone)
        if phone != user.phone_e164:
            step_up.consume(session, user, step_up_token)
            user.phone_e164 = phone
            changed.append("phone")
    if changed:
        # Field names only: the values are personal data.
        record(session, "profile.updated", user.id, request_ip(request), {"fields": changed})
        if "phone" in changed:
            salary_service.requeue_after_profile_update(session, user)
            queue_security_alert(session, user, "phone_changed")
        session.commit()
    return profile_out(session, user)


@router.post("/email-change", response_model=EmailChangeStarted, status_code=202)
def start_email_change(
    data: EmailChangeRequest,
    request: Request,
    background: BackgroundTasks,
    user: User = Depends(step_up.require_step_up),
    session: Session = Depends(get_db),
) -> EmailChangeStarted:
    limiter.check(f"email_change:user:{user.id}", 5, 3600)
    change, code = email_change.start(session, user, str(data.new_email), request_ip(request))
    session.commit()
    background.add_task(email_change.send_code, change.new_email, code, change.id)
    return EmailChangeStarted(
        new_email_masked=email_change.mask_email(change.new_email), expires_at=change.expires_at
    )


@router.post("/email-change/confirm", response_model=UserOut)
def confirm_email_change(
    data: EmailChangeConfirm,
    request: Request,
    user: User = Depends(require_email_verified),
    family: UUID | None = Depends(current_session_family),
    session: Session = Depends(get_db),
) -> UserOut:
    """
    Switches the sign-in email and signs every other device out. This device keeps its refresh
    session; its access token stops working and the client refreshes from the cookie.
    """
    limiter.check(f"email_change_confirm:user:{user.id}", 10, 900)
    try:
        email_change.confirm(session, user, data.code, request_ip(request), family)
        session.commit()
    except AppError:
        session.commit()  # keeps the failed-attempt count and the audit record
        raise
    except IntegrityError:
        session.rollback()
        raise AppError("EMAIL_TAKEN", "That email address is already in use.", 409) from None
    from app.modules.auth.router import as_out

    return as_out(session, user)


@router.delete("/email-change", status_code=204)
def cancel_email_change(
    request: Request,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> Response:
    email_change.cancel(session, user, request_ip(request))
    session.commit()
    return Response(status_code=204)


@router.put("/salary-schedule", response_model=SalaryScheduleOut)
def update_salary_schedule(
    data: SalaryScheduleUpdate,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> SalaryScheduleOut:
    user.expected_salary_day = data.expected_salary_day
    income = data.model_fields_set & {"employer_name", "monthly_salary_minor"}
    for field in income:
        setattr(user, field, getattr(data, field))
    record(
        session,
        "salary_schedule.updated",
        user.id,
        # Which income fields changed, never their values.
        metadata={"expected_salary_day": data.expected_salary_day, "income_fields": sorted(income)},
    )
    session.commit()
    return salary_schedule_out(session, user)


@router.get("/salary-schedule", response_model=SalaryScheduleOut)
def get_salary_schedule(
    user: User = Depends(require_email_verified), session: Session = Depends(get_db)
) -> SalaryScheduleOut:
    return salary_schedule_out(session, user)


def salary_schedule_out(session: Session, user: User) -> SalaryScheduleOut:
    return SalaryScheduleOut.model_validate(salary_service.schedule(session, user))


def onboarding_response(session: Session, user: User) -> OnboardingOut:
    snapshot, eligibility = service.get_eligibility(session, user)
    raw_steps, next_step, is_complete = onboarding(snapshot)
    steps = [OnboardingStepOut(**step) for step in raw_steps]
    capabilities = {
        action: CapabilityOut(
            allowed=eligibility.allowed[action],
            reason_code=eligibility.denials[action].reason_code
            if action in eligibility.denials
            else None,
            message=eligibility.denials[action].message if action in eligibility.denials else None,
            unlock_step=eligibility.denials[action].unlock_step
            if action in eligibility.denials
            else None,
        )
        for action in eligibility.allowed
    }
    return OnboardingOut(
        steps=steps,
        next_step=next_step,
        completed_count=sum(step.status == "complete" for step in steps),
        total_count=len(steps),
        is_complete=is_complete,
        kyc_status=snapshot.kyc_status,
        capabilities=capabilities,
    )


@router.get("/onboarding", response_model=OnboardingOut)
def get_onboarding(
    response: Response,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> OnboardingOut:
    response.headers["Cache-Control"] = "no-store"
    return onboarding_response(session, user)
