import re
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.modules.wallets.schemas import LinkedRuleOut

BENEFICIARY_CATEGORIES = ("family", "personal", "rent", "utilities", "education", "bills", "other")
NARRATION_PATTERN = re.compile(r"^[A-Za-z0-9 .,'\-/&()]*$")


def _category(value: object) -> object:
    if isinstance(value, str) and value not in BENEFICIARY_CATEGORIES:
        raise ValueError(f"Category must be one of: {', '.join(BENEFICIARY_CATEGORIES)}.")
    return value


def _narration(value: object) -> object:
    if isinstance(value, str):
        value = value.strip() or None
        if value and not NARRATION_PATTERN.match(value):
            raise ValueError("Use letters, numbers, spaces and . , ' - / & ( ) only.")
    return value


def _trim(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


class BeneficiaryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    category: str
    bank_code: str = Field(min_length=1, max_length=10)
    account_number: str = Field(pattern=r"^\d{10}$")
    narration: str | None = Field(default=None, max_length=50)
    lookup_token: str | None = Field(default=None, max_length=2048)

    _trim_name = field_validator("name", mode="before")(_trim)
    _check_category = field_validator("category")(_category)
    _check_narration = field_validator("narration", mode="before")(_narration)


class BeneficiaryUpdate(BaseModel):
    """Only the fields sent change. A new bank or number is checked like a new beneficiary."""

    name: str | None = Field(default=None, min_length=1, max_length=60)
    category: str | None = None
    narration: str | None = Field(default=None, max_length=50)
    bank_code: str | None = Field(default=None, min_length=1, max_length=10)
    account_number: str | None = Field(default=None, pattern=r"^\d{10}$")
    lookup_token: str | None = Field(default=None, max_length=2048)

    _trim_name = field_validator("name", mode="before")(_trim)
    _check_category = field_validator("category")(_category)
    _check_narration = field_validator("narration", mode="before")(_narration)


class BeneficiarySummaryOut(BaseModel):
    id: UUID
    name: str
    category: str
    bank_name: str
    account_number_masked: str
    account_name: str | None
    verified: bool
    linked_rule: LinkedRuleOut | None


class BeneficiaryChange(BaseModel):
    rule_affected: bool


class BeneficiaryOut(BeneficiarySummaryOut):
    bank_code: str
    narration: str | None
    created_at: datetime
    archived_at: datetime | None
    details: BeneficiaryChange | None = None


class ResolveRequest(BaseModel):
    bank_code: str = Field(min_length=1, max_length=10)
    account_number: str = Field(pattern=r"^\d{10}$")


class ResolveOut(BaseModel):
    account_name: str | None
    lookup_token: str | None = None
    expires_at: datetime | None = None
    lookup_supported: bool = True


class BankOut(BaseModel):
    code: str
    name: str


class AccountNumberOut(BaseModel):
    account_number: str


class TransferOut(BaseModel):
    id: UUID
    reference: str
    status: str
    display_status: str
    is_uncertain: bool = False
    amount_minor: int
    created_at: datetime
    receipt_available: bool


class TransferPage(BaseModel):
    items: list[TransferOut]
    next_cursor: str | None
