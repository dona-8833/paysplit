from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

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
    #: The demo account (DEMO_ACCOUNT_ENABLED): the app offers "Pay salary" for practice.
    is_demo: bool = False


class ProfileUpdate(BaseModel):
    country_code: str = Field(min_length=2, max_length=2)
    phone: str = Field(min_length=1, max_length=40)


class PendingEmailChangeOut(BaseModel):
    new_email_masked: str
    expires_at: datetime


class ProfileOut(BaseModel):
    first_name: str
    last_name: str
    email: str
    country_code: str | None
    phone_e164: str | None
    phone_masked: str | None
    profile_complete: bool
    email_masked: str
    country_name: str | None
    # Names can change only until identity verification starts: after that they must match it.
    name_editable: bool
    name_locked_reason: str | None
    country_editable: bool
    pending_email_change: PendingEmailChangeOut | None
    # When the password was last changed or reset; the signup time if it never was.
    password_updated_at: datetime | None = None


def _strip(value: object) -> object:
    return " ".join(value.split()) if isinstance(value, str) else value


class ProfilePatch(BaseModel):
    """Only the fields being changed. A phone change needs a step-up token."""

    model_config = ConfigDict(extra="forbid")

    first_name: str | None = Field(default=None, min_length=1, max_length=50)
    last_name: str | None = Field(default=None, min_length=1, max_length=50)
    phone: str | None = Field(default=None, min_length=1, max_length=40)

    @field_validator("first_name", "last_name", "phone", mode="before")
    @classmethod
    def strip_spaces(cls, value: object) -> object:
        return _strip(value)


class EmailChangeRequest(BaseModel):
    new_email: EmailStr

    @field_validator("new_email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class EmailChangeStarted(BaseModel):
    new_email_masked: str
    expires_at: datetime


class EmailChangeConfirm(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")

    @field_validator("code", mode="before")
    @classmethod
    def strip_code(cls, value: object) -> object:
        return value.replace(" ", "") if isinstance(value, str) else value


class SalaryScheduleUpdate(BaseModel):
    """Only the income fields sent change; leaving them out keeps what's stored."""

    expected_salary_day: int = Field(ge=1, le=31)
    employer_name: str | None = Field(default=None, min_length=1, max_length=100)
    monthly_salary_minor: int | None = Field(default=None, gt=0, le=10**15)

    @field_validator("employer_name", mode="before")
    @classmethod
    def trim_employer(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class SalaryScheduleOut(BaseModel):
    expected_salary_day: int | None
    employer_name: str | None = None
    monthly_salary_minor: int | None = None
    next_expected_salary_date: str | None
    next_expected_split_date: str | None
    cycle_status: str | None
    is_estimate: bool
    impact_note: str | None = None


class ClosureBody(BaseModel):
    reason_code: Literal["not_using", "switching", "fees_or_limits", "privacy", "other"]
    reason_text: str | None = Field(default=None, max_length=500)
    confirm_text: str

    @field_validator("reason_text", mode="before")
    @classmethod
    def blank_is_none(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip() or None
        return value

    @field_validator("confirm_text")
    @classmethod
    def must_type_close(cls, value: str) -> str:
        if value.strip() != "CLOSE":
            raise ValueError("Type CLOSE to confirm.")
        return value.strip()


class AvatarIn(BaseModel):
    """A data URL: `data:image/jpeg;base64,...`. JPEG, PNG or WebP, at most 300 KB."""

    image: str = Field(min_length=1, max_length=420_000)


class AvatarOut(BaseModel):
    avatar_url: str | None
    updated_at: datetime | None = None
