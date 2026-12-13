from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.modules.splits.schemas import ExecutionSummaryOut

Direction = Literal["in", "out", "internal"]
DIRECTIONS: tuple[Direction, ...] = ("in", "out", "internal")


class TransactionListItem(BaseModel):
    id: UUID
    reference: str
    type: str
    type_label: str
    direction: Direction
    description: str
    category: str | None
    source_label: str | None
    destination_label: str | None
    amount_minor: int
    fee_minor: int
    currency: str
    status: str
    display_status: str
    status_label: str
    is_uncertain: bool
    created_at: datetime
    completed_at: datetime | None
    receipt_available: bool
    is_test: bool


class TransactionPage(BaseModel):
    items: list[TransactionListItem]
    next_cursor: str | None
    #: How many transactions match the filters, across all pages.
    total: int


class TransactionDetail(TransactionListItem):
    total_minor: int
    provider_reference: str | None
    related_transaction: dict[str, object] | None = None


class DashboardPeriod(BaseModel):
    key: str
    from_: str = Field(alias="from")
    to: str
    label: str
    timezone: str

    model_config = {"populate_by_name": True}


class DashboardSalaryAccount(BaseModel):
    status: str
    account_name: str | None
    account_number: str | None
    bank_name: str | None
    is_test: bool
    share_text: str | None
    next_action: dict[str, object] | None


class DashboardBalances(BaseModel):
    salary_account_minor: int | None
    unallocated_salary_minor: int
    wallets_total_minor: int
    pending_outgoing_minor: int


class PeriodTotals(BaseModel):
    salary_received_minor: int = 0
    salary_received_count: int = 0
    allocated_to_wallets_minor: int = 0
    transferred_to_beneficiaries_minor: int = 0
    total_allocated_minor: int = 0
    moved_back_from_wallets_minor: int = 0
    returned_to_salary_minor: int = 0
    fees_charged_minor: int = 0
    # What the wallets still hold of this period's allocations (money moved back counts as salary
    # again), and the period's salary that went to no wallet or beneficiary. Computed here so the
    # dashboard never works money out itself.
    kept_in_wallets_minor: int = 0
    salary_remaining_minor: int = 0


class SalaryInConfirmation(BaseModel):
    count: int
    amount_minor: int


class DashboardRunNow(BaseModel):
    allowed: bool
    reason_code: str | None
    message: str | None
    unallocated_minor: int


class DashboardWallet(BaseModel):
    id: UUID
    name: str
    category: str
    accent_color: str | None = None
    balance_minor: int
    target_amount_minor: int | None
    progress_percent: float | None


class MonthlyFlow(BaseModel):
    month: str
    salary_received_minor: int = 0
    to_wallets_minor: int = 0
    to_beneficiaries_minor: int = 0


class AttentionLink(BaseModel):
    kind: str
    id: str | None = None


class AttentionItem(BaseModel):
    code: str
    message: str
    count: int | None = None
    amount_minor: int | None = None
    link: AttentionLink | None = None


class DashboardSummary(BaseModel):
    as_of: datetime
    period: DashboardPeriod
    salary_account: DashboardSalaryAccount
    balances: DashboardBalances
    period_totals: PeriodTotals
    salary_in_confirmation: SalaryInConfirmation
    schedule: dict[str, object]
    run_now: DashboardRunNow
    last_execution: ExecutionSummaryOut | None
    recent_splits: list[ExecutionSummaryOut]
    wallets: list[DashboardWallet]
    recent_transactions: list[TransactionListItem]
    monthly_flow: list[MonthlyFlow]
    attention: list[AttentionItem]


class ReceiptSource(BaseModel):
    label: str
    masked_account: str | None


class ReceiptParty(ReceiptSource):
    bank_name: str | None


class ReceiptIssuer(BaseModel):
    name: str
    support_email: str | None


class ReceiptData(BaseModel):
    receipt_number: str
    title: str
    reference: str
    type_label: str
    amount_minor: int
    fee_minor: int
    total_minor: int
    currency: str
    status_label: str
    date_time: datetime
    source: ReceiptSource
    destination: ReceiptParty
    provider_reference: str | None
    split_reference: str | None
    rule_name: str | None
    issuer: ReceiptIssuer
    generated_at: datetime
    is_test: bool


# --- Trace (FR-27): how a transaction came about, from salary to ledger ---


class TraceTransaction(BaseModel):
    id: UUID
    reference: str
    type: str
    type_label: str
    status: str
    display_status: str


class TraceSalaryPayment(BaseModel):
    id: UUID
    reference: str
    amount_minor: int
    confirmed_at: datetime | None
    pay_cycle: str | None


class TraceExecution(BaseModel):
    id: UUID
    reference: str
    trigger: str
    pay_cycle: str | None
    status: str
    executed_at: datetime


class TraceAllocation(BaseModel):
    id: UUID
    position: int
    status: str
    reason_code: str | None
    reason_message: str | None
    requested_minor: int
    actual_minor: int
    available_before_minor: int


class TraceRule(BaseModel):
    """The rule as the split copied it; later edits don't change this."""

    id: UUID | None
    name: str
    version: int | None
    method: str
    value: int
    priority: int
    deleted: bool


class TraceAttempt(BaseModel):
    attempt: int
    kind: str
    at: datetime
    label: str


class TracePayout(BaseModel):
    reference: str
    attempts: list[TraceAttempt]


class TraceLedgerLine(BaseModel):
    journal_kind: str
    label: str
    posted_at: datetime
    amount_minor: int
    from_label: str
    to_label: str


class TraceRelated(BaseModel):
    id: UUID
    reference: str
    type: str
    status: str


class TraceExecutionRef(BaseModel):
    id: UUID
    reference: str
    status: str


class TransactionTrace(BaseModel):
    transaction: TraceTransaction
    salary_payments: list[TraceSalaryPayment]
    execution: TraceExecution | None
    allocation: TraceAllocation | None
    rule: TraceRule | None
    payout: TracePayout | None
    ledger: list[TraceLedgerLine]
    related_transaction: TraceRelated | None
    executions_fed: list[TraceExecutionRef]
