"""User profile, country, phone, settings, and onboarding routes."""

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.deps import require_email_verified
from app.db.session import get_db
from app.modules.users import service
from app.modules.users.eligibility import onboarding
from app.modules.users.models import User
from app.modules.users.schemas import CapabilityOut, OnboardingOut, OnboardingStepOut

router = APIRouter(prefix="/me", tags=["users"])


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
