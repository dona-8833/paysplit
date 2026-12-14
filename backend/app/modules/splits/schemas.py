"""Split request and response schemas (FR-18 to FR-20). Money is kobo."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.modules.split_rules.schemas import DestinationOut

ExecutionStatus = Literal["processing", "pending", "successful", "partially_completed", "failed"]


class RunNowAllowance(BaseModel):
    allowed: bool
    reason_code: str | None = None
    message: str | None = None


class ExecutionSummaryOut(BaseModel):
    id: UUID
    reference: str
    # "admin": started by an admin test pay-in (FR-32); shown as "Started by PaySplit (test)".
    # "demo": the demo account's test salary, split on arrival; shown as "Automatic".
    trigger: Literal["automatic", "manual", "admin", "demo"]
    executed_at: datetime
    pay_cycle: str | None
    salary_amount_minor: int
    available_minor: int
    allocated_wallets_minor: int
    transferred_beneficiaries_minor: int
    pending_minor: int
    remaining_minor: int
    status: ExecutionStatus


class UnallocatedPaymentOut(BaseModel):
    """A confirmed salary payment no split has used yet, with why, in the user's words."""

    id: UUID
    amount_minor: int
    confirmed_at: datetime | None
    pay_cycle: str | None
    reason_code: str
    message: str


class OverviewOut(BaseModel):
    # What's in the salary account, and what the active rules would take from it now.
    salary_balance_minor: int = 0
    required_minor: int = 0
    unallocated_minor: int
    unallocated_payment_count: int
    unallocated_payments: list[UnallocatedPaymentOut] = []
    run_now: RunNowAllowance
    last_execution: ExecutionSummaryOut | None
    next_expected_split_date: str | None


class SourcePaymentOut(BaseModel):
    id: UUID
    amount_minor: int
    confirmed_at: datetime | None


class PreviewAllocationOut(BaseModel):
    position: int
    rule_id: UUID
    rule_name: str
    destination: DestinationOut
    method: Literal["fixed", "percentage"]
    value: int
    priority: int
    requested_minor: int
    expected_outcome: Literal["allocate", "transfer", "skip"]
    reason_code: str | None
    reason_message: str | None


class PreviewOut(BaseModel):
    source_payments: list[SourcePaymentOut]
    base_minor: int
    available_minor: int
    allocations: list[PreviewAllocationOut]
    # What the rules that fit ask for. shortfall_minor is always 0 now: a rule that doesn't fit
    # is skipped (INSUFFICIENT_FUNDS on its allocation) and the others still run. Kept for clients.
    required_minor: int = 0
    shortfall_minor: int = 0
    expected_allocated_minor: int
    expected_remaining_minor: int
    preview_token: str
    expires_at: datetime


class RunNowRequest(BaseModel):
    preview_token: str = Field(min_length=1, max_length=2048)


class TransactionOut(BaseModel):
    id: UUID
    reference: str
    status: str
    provider_reference_masked: str | None
    receipt_available: bool


class AllocationOut(BaseModel):
    id: UUID
    position: int
    priority: int
    rule_id: UUID | None
    rule_name: str
    rule_deleted: bool
    destination: DestinationOut
    method: Literal["fixed", "percentage"]
    value: int
    requested_minor: int
    actual_minor: int
    available_before_minor: int
    status: Literal["successful", "pending", "failed", "skipped"]
    reason_code: str | None
    reason_message: str | None
    transaction: TransactionOut | None
    updated_at: datetime


class ExecutionDetailOut(ExecutionSummaryOut):
    source_payments: list[SourcePaymentOut]
    allocations: list[AllocationOut]


class ExecutionPage(BaseModel):
    items: list[ExecutionSummaryOut]
    next_cursor: str | None
