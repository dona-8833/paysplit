from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.modules.users.eligibility import Action, ReasonCode, StepKey


class OnboardingSummary(BaseModel):
    next_step: StepKey | None
    is_complete: bool


class CapabilityOut(BaseModel):
    allowed: bool
    reason_code: ReasonCode | None
    message: str | None
    unlock_step: StepKey | None


class OnboardingStepOut(BaseModel):
    key: StepKey
    title: str
    status: str
    required_for: list[Action]
    blocking_reason: ReasonCode | None


class OnboardingOut(BaseModel):
    steps: list[OnboardingStepOut]
    next_step: StepKey | None
    completed_count: int
    total_count: int
    is_complete: bool
    kyc_status: str
    capabilities: dict[Action, CapabilityOut]


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    first_name: str
    last_name: str
    email: str
    email_verified: bool
    kyc_status: str
    created_at: datetime
    onboarding: OnboardingSummary


class ProfileUpdate(BaseModel):
    country_code: str = Field(min_length=2, max_length=2)
    phone: str = Field(min_length=1, max_length=40)


class ProfileOut(BaseModel):
    first_name: str
    last_name: str
    email: str
    country_code: str | None
    phone_e164: str | None
    phone_masked: str | None
    profile_complete: bool


class SalaryScheduleUpdate(BaseModel):
    expected_salary_day: int = Field(ge=1, le=31)


class SalaryScheduleOut(BaseModel):
    expected_salary_day: int | None
    next_expected_salary_date: str | None
    next_expected_split_date: str | None
    cycle_status: str | None
    is_estimate: bool
