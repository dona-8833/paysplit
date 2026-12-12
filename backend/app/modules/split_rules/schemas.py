"""Split rule request and response schemas.

Money is kobo; percentages are basis points (1250 = 12.5%).
"""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

RuleStatus = Literal["draft", "active", "paused"]
RuleMethod = Literal["fixed", "percentage"]
DestinationType = Literal["wallet", "beneficiary"]


def _trim(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


class Notice(BaseModel):
    code: str
    message: str


class DestinationOut(BaseModel):
    type: DestinationType
    id: UUID
    name: str
    category: str
    masked_account: str | None
    archived: bool
    # Beneficiaries only: "Mrs. Funke Adebayo (GTBank)".
    bank_name: str | None = None


class Readiness(BaseModel):
    can_execute: bool
    reasons: list[Notice]


class RuleSummaryOut(BaseModel):
    id: UUID
    name: str
    destination: DestinationOut
    method: RuleMethod
    fixed_amount_minor: int | None
    percentage_bp: int | None
    priority: int
    status: RuleStatus
    readiness: Readiness
    created_at: datetime
    # Moved by this rule's successful allocations since the 1st of this month (customer's time).
    allocated_this_month_minor: int = 0


class RuleDetailOut(RuleSummaryOut):
    version: int
    activated_at: datetime | None
    paused_at: datetime | None
    updated_at: datetime
    warnings: list[Notice]


class RulesSummaryOut(BaseModel):
    active_percentage_bp_total: int
    active_fixed_total_minor: int
    last_salary_minor: int | None
    # The monthly salary the customer gave us: what percentage rules are a share of.
    monthly_salary_minor: int | None = None
    warnings: list[Notice]


class RuleCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    destination_type: DestinationType
    destination_id: UUID
    method: RuleMethod
    value: int = Field(gt=0, description="Kobo for fixed rules, basis points for percentages.")
    priority: int = Field(ge=1, le=10)

    _trim_name = field_validator("name", mode="before")(_trim)


class RuleUpdate(BaseModel):
    """Only the fields sent change."""

    name: str | None = Field(default=None, min_length=1, max_length=60)
    destination_type: DestinationType | None = None
    destination_id: UUID | None = None
    method: RuleMethod | None = None
    value: int | None = Field(default=None, gt=0)
    priority: int | None = Field(default=None, ge=1, le=10)

    _trim_name = field_validator("name", mode="before")(_trim)


class ActivateRequest(BaseModel):
    confirm: bool = False


class RuleExecutionOut(BaseModel):
    execution_id: UUID
    execution_reference: str
    executed_at: datetime
    requested_minor: int
    actual_minor: int
    status: str
    reason_code: str | None


class RuleExecutionPage(BaseModel):
    items: list[RuleExecutionOut]
    next_cursor: str | None
