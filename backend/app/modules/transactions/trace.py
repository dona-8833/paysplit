"""FR-27 "How this happened": a transaction traced back through its split, rule and ledger.

Everything here is read from stored records; nothing is recalculated. Rows are scoped to the
transaction's owner, so a trace can never reach another person's data.
"""

from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.modules.ledger.models import LedgerAccount, LedgerEntry, LedgerJournal
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryPayment
from app.modules.split_rules.models import SplitRule
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.transactions.models import Transaction
from app.modules.transactions.schemas import (
    TraceAllocation,
    TraceAttempt,
    TraceExecution,
    TraceExecutionRef,
    TraceLedgerLine,
    TracePayout,
    TraceRelated,
    TraceRule,
    TraceSalaryPayment,
    TraceTransaction,
    TransactionTrace,
)
from app.modules.transactions.service import item
from app.modules.wallets.models import Wallet

JOURNAL_LABELS = {"split": "Split from salary", "wallet_to_salary": "Moved to salary account"}
# Transfers that leave PaySplit through a bank; only these have payout attempts.
PAYOUT_TYPES = {"beneficiary_transfer"}
FINISHED = {"successful": "The bank confirmed it", "failed": "The bank turned it down"}


def _pay_cycle(payment: SalaryPayment) -> str | None:
    return salary_service.payment_cycle(payment)


def _payment(payment: SalaryPayment) -> TraceSalaryPayment:
    return TraceSalaryPayment(
        id=payment.id,
        reference=payment.provider_reference,
        amount_minor=payment.amount_minor,
        confirmed_at=payment.confirmed_at,
        pay_cycle=_pay_cycle(payment),
    )


def _account_label(session: Session, account: LedgerAccount, user_id: UUID) -> str:
    if account.kind == "salary":
        return "your salary account"
    if account.kind == "wallet" and account.wallet_id:
        wallet = session.get(Wallet, account.wallet_id)
        if wallet is not None and wallet.user_id == user_id:
            return f"your {wallet.name} wallet"
        return "a wallet"
    return "outside PaySplit"


def _ledger(session: Session, user_id: UUID, journal_ids: set[UUID]) -> list[TraceLedgerLine]:
    if not journal_ids:
        return []
    journals = session.scalars(
        select(LedgerJournal)
        .where(LedgerJournal.id.in_(journal_ids))
        .order_by(LedgerJournal.posted_at, LedgerJournal.id)
    ).all()
    lines = []
    for journal in journals:
        entries = session.execute(
            select(LedgerEntry, LedgerAccount)
            .join(LedgerAccount, LedgerAccount.id == LedgerEntry.account_id)
            .where(LedgerEntry.journal_id == journal.id)
            .order_by(LedgerEntry.id)
        ).all()
        debits = [(e, a) for e, a in entries if e.side == "D"]
        credits = [(e, a) for e, a in entries if e.side == "C"]
        if not debits or not credits:
            continue

        def names(side: list[tuple[LedgerEntry, LedgerAccount]]) -> str:
            labels = dict.fromkeys(_account_label(session, a, user_id) for _, a in side)
            return " and ".join(labels)

        lines.append(
            TraceLedgerLine(
                journal_kind=journal.kind,
                label=JOURNAL_LABELS.get(journal.kind) or journal.description or journal.kind,
                posted_at=journal.posted_at,
                amount_minor=sum(e.amount_minor for e, _ in credits),
                from_label=names(debits),
                to_label=names(credits),
            )
        )
    return lines


def _payout(row: Transaction) -> TracePayout | None:
    """Attempts come from the transaction itself: sent, then the bank's answer if there is one."""
    if row.type not in PAYOUT_TYPES or not row.provider_reference:
        return None
    attempts = [
        TraceAttempt(attempt=1, kind="initiated", at=row.created_at, label="Sent to the bank")
    ]
    if row.completed_at and row.status in FINISHED:
        attempts.append(
            TraceAttempt(
                attempt=1, kind=row.status, at=row.completed_at, label=FINISHED[row.status]
            )
        )
    return TracePayout(reference=row.provider_reference, attempts=attempts)


def build(session: Session, row: Transaction) -> TransactionTrace:
    user_id = row.user_id
    shown = item(row)
    journal_ids = set(
        session.scalars(select(LedgerJournal.id).where(LedgerJournal.transaction_id == row.id))
    )

    execution = None
    if row.split_execution_id:
        execution = session.scalar(
            select(SplitExecution).where(
                SplitExecution.id == row.split_execution_id, SplitExecution.user_id == user_id
            )
        )
    allocation = None
    if execution is not None and row.split_allocation_id:
        allocation = session.scalar(
            select(SplitAllocation).where(
                SplitAllocation.id == row.split_allocation_id,
                SplitAllocation.execution_id == execution.id,
            )
        )
        if allocation is not None and allocation.ledger_journal_id:
            journal_ids.add(allocation.ledger_journal_id)

    rule = None
    if allocation is not None:
        current = (
            session.scalar(
                select(SplitRule).where(
                    SplitRule.id == allocation.rule_id, SplitRule.user_id == user_id
                )
            )
            if allocation.rule_id
            else None
        )
        deleted = current is None or current.deleted_at is not None
        rule = TraceRule(
            id=None if deleted else allocation.rule_id,
            name=allocation.rule_name,
            version=None,
            method=allocation.method,
            value=allocation.value,
            priority=allocation.priority,
            deleted=deleted,
        )

    payments: list[SalaryPayment] = []
    executions_fed: list[TraceExecutionRef] = []
    if execution is not None:
        payments = list(
            session.scalars(
                select(SalaryPayment)
                .where(
                    SalaryPayment.user_id == user_id,
                    SalaryPayment.split_execution_id == execution.id,
                )
                .order_by(SalaryPayment.confirmed_at, SalaryPayment.id)
            ).all()
        )
    elif row.type == "salary_credit":
        conditions = [SalaryPayment.transaction_id == row.id]
        if row.salary_payment_id:
            conditions.append(SalaryPayment.id == row.salary_payment_id)
        payments = list(
            session.scalars(
                select(SalaryPayment).where(SalaryPayment.user_id == user_id, or_(*conditions))
            ).all()
        )
        fed_ids = {p.split_execution_id for p in payments if p.split_execution_id}
        if fed_ids:
            executions_fed = [
                TraceExecutionRef(id=e.id, reference=e.reference, status=e.status)
                for e in session.scalars(
                    select(SplitExecution)
                    .where(SplitExecution.id.in_(fed_ids), SplitExecution.user_id == user_id)
                    .order_by(SplitExecution.executed_at)
                )
            ]
        journal_ids.update(p.ledger_journal_id for p in payments if p.ledger_journal_id)

    related = None
    if row.related_transaction_id:
        other = session.scalar(
            select(Transaction).where(
                Transaction.id == row.related_transaction_id, Transaction.user_id == user_id
            )
        )
        if other is not None:
            related = TraceRelated(
                id=other.id, reference=other.reference, type=other.type, status=other.status
            )

    return TransactionTrace(
        transaction=TraceTransaction(
            id=row.id,
            reference=row.reference,
            type=row.type,
            type_label=shown.type_label,
            status=row.status,
            display_status=shown.display_status,
        ),
        salary_payments=[_payment(p) for p in payments],
        execution=TraceExecution(
            id=execution.id,
            reference=execution.reference,
            trigger=execution.trigger,
            pay_cycle=execution.pay_cycle,
            status=execution.status,
            executed_at=execution.executed_at,
        )
        if execution
        else None,
        allocation=TraceAllocation(
            id=allocation.id,
            position=allocation.position,
            status=allocation.status,
            reason_code=allocation.reason_code,
            reason_message=allocation.reason_message,
            requested_minor=allocation.requested_minor,
            actual_minor=allocation.actual_minor,
            available_before_minor=allocation.available_before_minor,
        )
        if allocation
        else None,
        rule=rule,
        payout=_payout(row),
        ledger=_ledger(session, user_id, journal_ids),
        related_transaction=related,
        executions_fed=executions_fed,
    )
