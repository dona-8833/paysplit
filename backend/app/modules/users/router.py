"""User profile, country, phone, settings, and onboarding routes."""

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_email_verified
from app.db.session import get_db
from app.modules.audit.service import record
from app.modules.kyc.models import KycVerification
from app.modules.salary_account import service as salary_service
from app.modules.users import service
from app.modules.users.eligibility import onboarding
from app.modules.users.models import User
from app.modules.users.profile import normalize_profile
from app.modules.users.schemas import (
    CapabilityOut,
    OnboardingOut,
    OnboardingStepOut,
    ProfileOut,
    ProfileUpdate,
    SalaryScheduleOut,
    SalaryScheduleUpdate,
)

router = APIRouter(prefix="/me", tags=["users"])


def profile_out(user: User) -> ProfileOut:
    masked = (
        f"{'*' * max(0, len(user.phone_e164) - 4)}{user.phone_e164[-4:]}"
        if user.phone_e164
        else None
    )
    return ProfileOut(
        first_name=user.first_name,
        last_name=user.last_name,
        email=user.email,
        country_code=user.country_code,
        phone_e164=user.phone_e164,
        phone_masked=masked,
        profile_complete=bool(user.country_code and user.phone_e164),
    )


@router.get("/profile", response_model=ProfileOut)
def get_profile(user: User = Depends(require_email_verified)) -> ProfileOut:
    return profile_out(user)


@router.put("/profile", response_model=ProfileOut)
def update_profile(
    data: ProfileUpdate,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> ProfileOut:
    country = data.country_code.upper()
    phone = normalize_profile(country, data.phone)
    if user.country_code and user.country_code != country:
        if session.scalar(select(KycVerification.id).where(KycVerification.user_id == user.id)):
            from app.core.exceptions import AppError

            raise AppError(
                "PROFILE_COUNTRY_LOCKED",
                "Country cannot be changed after verification has started.",
                409,
            )
    user.country_code, user.phone_e164 = country, phone
    record(session, "profile.updated", user.id, metadata={"country_code": country})
    salary_service.requeue_after_profile_update(session, user)
    session.commit()
    return profile_out(user)


@router.put("/salary-schedule", response_model=SalaryScheduleOut)
def update_salary_schedule(
    data: SalaryScheduleUpdate,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> SalaryScheduleOut:
    user.expected_salary_day = data.expected_salary_day
    record(
        session,
        "salary_schedule.updated",
        user.id,
        metadata={"expected_salary_day": data.expected_salary_day},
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
