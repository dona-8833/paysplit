from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

WALLET_CATEGORIES = (
    "savings",
    "emergency",
    "rent",
    "bills",
    "education",
    "travel",
    "investment",
    "other",
)


def _category(value: object) -> object:
    if isinstance(value, str) and value not in WALLET_CATEGORIES:
        raise ValueError(f"Category must be one of: {', '.join(WALLET_CATEGORIES)}.")
    return value


def _trim(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


class WalletCreate(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    category: str
    target_amount_minor: int | None = Field(default=None, gt=0)
    description: str | None = Field(default=None, max_length=200)

    _trim_name = field_validator("name", mode="before")(_trim)
    _check_category = field_validator("category")(_category)


class WalletUpdate(BaseModel):
    """Only the fields sent change; `target_amount_minor: null` removes the target."""

    name: str | None = Field(default=None, min_length=1, max_length=40)
    category: str | None = None
    target_amount_minor: int | None = Field(default=None, gt=0)
    description: str | None = Field(default=None, max_length=200)

    _trim_name = field_validator("name", mode="before")(_trim)
    _check_category = field_validator("category")(_category)


class LinkedRuleOut(BaseModel):
    id: UUID
    name: str
    method: Literal["percentage", "fixed"]
    value: int
    priority: int
    status: str


class MoveAllowanceOut(BaseModel):
    allowed: bool
    reason_code: str | None = None
    message: str | None = None


class WalletSummaryOut(BaseModel):
    id: UUID
    name: str
    category: str
    target_amount_minor: int | None
    available_balance_minor: int
    progress_percent: float | None
    linked_rule: LinkedRuleOut | None
    archived_at: datetime | None
    created_at: datetime


class WalletOut(WalletSummaryOut):
    description: str | None
    currency: str
    pending_minor: int
    total_allocated_minor: int
    total_moved_to_salary_minor: int
    can_move_to_salary: MoveAllowanceOut


class ActivityItem(BaseModel):
    id: str
    # The transaction behind this posting, for its detail page; null if there isn't one.
    transaction_id: UUID | None = None
    reference: str
    type: str
    status: str
    # Same meaning as on transactions: what to show, and whether the outcome is still unknown.
    display_status: str
    is_uncertain: bool = False
    amount_minor: int
    direction: Literal["in", "out"]
    description: str | None
    created_at: datetime


class ActivityPage(BaseModel):
    items: list[ActivityItem]
    next_cursor: str | None


class MoveWalletRequest(BaseModel):
    amount_minor: int = Field(gt=0)


class QuoteSource(BaseModel):
    wallet_id: UUID
    name: str


class QuoteDestination(BaseModel):
    account_name: str
    account_number_masked: str
    bank_name: str


class MoveQuoteOut(BaseModel):
    source: QuoteSource
    destination: QuoteDestination
    amount_minor: int
    fee_minor: int
    total_debit_minor: int
    available_balance_minor: int
    allowed: bool
    reason_code: str | None


class MoveTransactionOut(BaseModel):
    id: UUID
    reference: str
    status: str
    amount_minor: int
    created_at: datetime


class MoveResultOut(BaseModel):
    transaction: MoveTransactionOut
    wallet_balance_minor: int
    salary_balance_minor: int
