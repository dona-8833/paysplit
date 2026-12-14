"""Split overview, Run Now preview, and split history (FR-18 to FR-20)."""

import logging
from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryPayment
from app.modules.salary_account.schedule import expected_date_for_month
from app.modules.split_rules import service as rules
from app.modules.split_rules.models import SplitRule
from app.modules.split_rules.schemas import DestinationOut
from app.modules.split_rules.service import Destination
from app.modules.splits import engine
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.splits.schemas import (
    AllocationOut,
    ExecutionDetailOut,
    ExecutionPage,
    ExecutionSummaryOut,
    OverviewOut,
    PreviewAllocationOut,
    PreviewOut,
    RunNowAllowance,
    SourcePaymentOut,
    TransactionOut,
    UnallocatedPaymentOut,
)
from app.modules.users.eligibility import Action
from app.modules.users.models import User
from app.modules.users.policy import Decision, check_financial_action
from app.modules.wallets.service import reference as transaction_reference

logger = logging.getLogger(__name__)


def can_execute_for(session: Session, user: User) -> Decision:
    """The split engine must call this before executing saved split rules."""
    return check_financial_action(session, user, Action.execute_split)


def destination_out(destination: Destination) -> DestinationOut:
    return DestinationOut(
        type=destination.type,  # type: ignore[arg-type]
        id=destination.id,
        name=destination.name,
        category=destination.category,
        masked_account=destination.masked_account,
        archived=destination.archived,
        bank_name=destination.bank_name,
    )


def summary_out(execution: SplitExecution) -> ExecutionSummaryOut:
    return ExecutionSummaryOut.model_validate(execution, from_attributes=True)


def _payments_out(payments: list[SalaryPayment]) -> list[SourcePaymentOut]:
    return [
        SourcePaymentOut(id=p.id, amount_minor=p.amount_minor, confirmed_at=p.confirmed_at)
        for p in payments
    ]


def detail_out(session: Session, user: User, execution: SplitExecution) -> ExecutionDetailOut:
    payments = session.scalars(
        select(SalaryPayment)
        .where(SalaryPayment.split_execution_id == execution.id)
        .order_by(SalaryPayment.confirmed_at)
    ).all()
    rows = session.scalars(
        select(SplitAllocation)
        .where(SplitAllocation.execution_id == execution.id)
        .order_by(SplitAllocation.position)
    ).all()
    allocations = []
    for row in rows:
        rule = session.get(SplitRule, row.rule_id) if row.rule_id else None
        current = rules.resolve_destination(
            session, user.id, row.destination_type, row.destination_id
        )
        destination = Destination(
            row.destination_type,
            row.destination_id,
            row.destination_name,
            row.destination_category,
            row.destination_masked,
            current is None or current.archived,
        )
        transaction = (
            TransactionOut(
                id=row.ledger_journal_id,
                reference=transaction_reference(row.ledger_journal_id),
                status=row.transaction_status or row.status,
                provider_reference_masked=None,
                receipt_available=False,
            )
            if row.ledger_journal_id
            else None
        )
        allocations.append(
            AllocationOut(
                id=row.id,
                position=row.position,
                priority=row.priority,
                rule_id=row.rule_id,
                rule_name=row.rule_name,
                rule_deleted=rule is None or rule.deleted_at is not None,
                destination=destination_out(destination),
                method=row.method,  # type: ignore[arg-type]
                value=row.value,
                requested_minor=row.requested_minor,
                actual_minor=row.actual_minor,
                available_before_minor=row.available_before_minor,
                status=row.status,  # type: ignore[arg-type]
                reason_code=row.reason_code,
                reason_message=row.reason_message,
                transaction=transaction,
                updated_at=row.updated_at,
            )
        )
    return ExecutionDetailOut(
        **summary_out(execution).model_dump(),
        source_payments=_payments_out(list(payments)),
        allocations=allocations,
    )


def current_plan(session: Session, user: User) -> engine.Plan | None:
    """What Run Now would do right now, or None without an active salary account."""
    account = engine.active_salary_account(session, user)
    if account is None:
        return None
    balance = engine.salary_ledger(session, account).balance_minor
    payments = engine.unsplit_payments(session, user.id)
    return engine.make_plan(
        session, user, payments, rules.active_rules(session, user.id), balance, whole_balance=True
    )


def run_now_allowance(
    session: Session, user: User, plan: engine.Plan | None = None
) -> RunNowAllowance:
    """Run Now splits whatever the salary account holds. Rules that don't fit are skipped, so it
    can run as long as at least one rule fits that balance."""
    decision = check_financial_action(session, user, Action.run_split_now)
    if not decision.allowed:
        reason = (decision.details or {}).get("reason_code") or decision.code
        return RunNowAllowance(allowed=False, reason_code=str(reason), message=decision.message)
    if not rules.active_rules(session, user.id):
        return RunNowAllowance(
            allowed=False, reason_code="NO_ACTIVE_RULES", message="Activate a split rule first"
        )
    plan = plan or current_plan(session, user)
    if plan is None:
        return RunNowAllowance(
            allowed=False,
            reason_code="ACTION_RESTRICTED",
            message="Your salary account isn't active",
        )
    if plan.available_minor <= 0:
        return RunNowAllowance(
            allowed=False,
            reason_code="NO_UNALLOCATED_FUNDS",
            message="No money in your salary account to split",
        )
    if plan.required_minor == 0 and plan.short_rules:
        smallest = min(a.requested_minor for a in plan.short_rules)
        return RunNowAllowance(
            allowed=False,
            reason_code="INSUFFICIENT_FUNDS",
            message=f"Your balance of {engine.naira(plan.available_minor)} doesn't cover any "
            f"of your rules (the smallest needs {engine.naira(smallest)})",
        )
    if plan.required_minor == 0:
        return RunNowAllowance(
            allowed=False,
            reason_code="NOTHING_TO_SPLIT",
            message="None of your active rules can move money right now",
        )
    return RunNowAllowance(allowed=True)


def last_execution(session: Session, user_id: UUID) -> SplitExecution | None:
    return session.scalar(
        select(SplitExecution)
        .where(SplitExecution.user_id == user_id)
        .order_by(SplitExecution.executed_at.desc(), SplitExecution.id.desc())
        .limit(1)
    )


def pay_cycle(payment: SalaryPayment) -> str:
    """The month a payment counts towards, as the engine stamps it on a split: the customer's own
    month, so a salary landing just after midnight on the 1st belongs to the new month."""
    return salary_service.payment_cycle(payment) or ""


def _month(cycle: str) -> str:
    return datetime.strptime(cycle, "%Y-%m").strftime("%B %Y")


def unallocated_out(
    session: Session, user: User, payments: list[SalaryPayment], allowance: RunNowAllowance
) -> list[UnallocatedPaymentOut]:
    """Each waiting payment with why it hasn't been split, so a second payment explains itself."""
    cycles = {pay_cycle(p) for p in payments}
    split_cycles = (
        set(
            session.scalars(
                select(SplitExecution.pay_cycle).where(
                    SplitExecution.user_id == user.id, SplitExecution.pay_cycle.in_(cycles)
                )
            )
        )
        if cycles
        else set()
    )
    items = []
    for payment in payments:
        cycle = pay_cycle(payment)
        if not allowance.allowed and allowance.reason_code == "NO_ACTIVE_RULES":
            code, message = "NO_ACTIVE_RULES", "Activate a split rule to split this payment."
        elif not allowance.allowed and allowance.reason_code == "INSUFFICIENT_FUNDS":
            code = "INSUFFICIENT_FUNDS"
            message = f"{allowance.message}, so nothing can be split yet."
        elif not allowance.allowed and allowance.reason_code != "NOTHING_TO_SPLIT":
            code = "NOT_ELIGIBLE"
            message = allowance.message or "Your account can't split salary right now."
        elif payment.auto_split_skipped_reason == "BEFORE_SALARY_DAY":
            code = "BEFORE_SALARY_DAY"
            message = "This arrived before your salary day, so it wasn't split automatically. "
            message += "Use Run Now to split it."
        elif cycle in split_cycles:
            code = "CYCLE_ALREADY_SPLIT"
            message = (
                f"Your {_month(cycle)} salary was already split. Use Run Now to split this one too."
            )
        else:
            code, message = "AWAITING_SPLIT", "This will be split next. You can also use Run Now."
        items.append(
            UnallocatedPaymentOut(
                id=payment.id,
                amount_minor=payment.amount_minor,
                confirmed_at=payment.confirmed_at,
                pay_cycle=cycle,
                reason_code=code,
                message=message,
            )
        )
    return items


def overview(session: Session, user: User) -> OverviewOut:
    payments = engine.unsplit_payments(session, user.id)
    last = last_execution(session, user.id)
    plan = current_plan(session, user)
    allowance = run_now_allowance(session, user, plan)
    return OverviewOut(
        salary_balance_minor=salary_service.balance_minor(
            session, engine.active_salary_account(session, user)
        )
        or 0,
        required_minor=plan.required_minor if plan else 0,
        unallocated_minor=sum(p.amount_minor for p in payments),
        unallocated_payment_count=len(payments),
        unallocated_payments=unallocated_out(session, user, payments, allowance),
        run_now=allowance,
        last_execution=summary_out(last) if last else None,
        next_expected_split_date=salary_service.schedule(session, user)["next_expected_split_date"],  # type: ignore[arg-type]
    )


def preview(session: Session, user: User) -> PreviewOut:
    account = engine.active_salary_account(session, user)
    if account is None:
        raise AppError("ACTION_RESTRICTED", "Your salary account isn't active.", 403)
    payments = engine.unsplit_payments(session, user.id)
    balance = engine.salary_ledger(session, account).balance_minor
    plan = engine.make_plan(
        session, user, payments, rules.active_rules(session, user.id), balance, whole_balance=True
    )
    token, expires = engine.issue_token(user, plan)
    return PreviewOut(
        source_payments=_payments_out(payments),
        base_minor=plan.base_minor,
        available_minor=plan.available_minor,
        allocations=[
            PreviewAllocationOut(
                position=a.position,
                rule_id=a.rule.id,
                rule_name=a.rule.name,
                destination=destination_out(a.destination),
                method=a.rule.method,  # type: ignore[arg-type]
                value=rules.rule_value(a.rule),
                priority=a.rule.priority,
                requested_minor=a.requested_minor,
                expected_outcome=a.outcome,  # type: ignore[arg-type]
                reason_code=a.reason_code,
                reason_message=a.reason_message,
            )
            for a in plan.allocations
        ],
        required_minor=plan.required_minor,
        # Rules that don't fit are skipped, never waited on: nothing is ever short.
        shortfall_minor=0,
        expected_allocated_minor=plan.allocated_minor,
        expected_remaining_minor=plan.remaining_minor,
        preview_token=token,
        expires_at=expires,
    )


def parse_cursor(cursor: str | None) -> int:
    """Cursors are opaque to clients; here they're the offset of the next page."""
    if cursor is None:
        return 0
    try:
        offset = int(cursor)
    except ValueError:
        raise AppError("INVALID_CURSOR", "The page cursor is not valid.", 422) from None
    if offset < 0:
        raise AppError("INVALID_CURSOR", "The page cursor is not valid.", 422)
    return offset


def list_executions(
    session: Session, user: User, status: str | None, cursor: str | None, limit: int
) -> ExecutionPage:
    offset = parse_cursor(cursor)
    query = select(SplitExecution).where(SplitExecution.user_id == user.id)
    if status:
        query = query.where(SplitExecution.status == status)
    rows = session.scalars(
        query.order_by(SplitExecution.executed_at.desc(), SplitExecution.id.desc())
        .offset(offset)
        .limit(limit + 1)
    ).all()
    return ExecutionPage(
        items=[summary_out(row) for row in rows[:limit]],
        next_cursor=str(offset + limit) if len(rows) > limit else None,
    )


def get_owned(session: Session, user: User, execution_id: UUID) -> SplitExecution:
    execution = session.scalar(
        select(SplitExecution).where(
            SplitExecution.id == execution_id, SplitExecution.user_id == user.id
        )
    )
    if execution is None:
        raise AppError("NOT_FOUND", "Split not found.", 404)
    return execution


def cycle_already_split(session: Session, user_id: UUID, cycle: str) -> bool:
    """Whether this month's salary already split automatically. Run Now splits don't count, so
    splitting other money early never stops the salary splitting when it lands."""
    return (
        session.scalar(
            select(SplitExecution.id)
            .where(
                SplitExecution.user_id == user_id,
                SplitExecution.pay_cycle == cycle,
                SplitExecution.trigger.in_(("automatic", "admin")),
            )
            .limit(1)
        )
        is not None
    )


def before_salary_day(user: User, payment: SalaryPayment) -> bool:
    """Whether the payment landed before the customer's salary day in its month (their time)."""
    if user.expected_salary_day is None:
        return False
    landed = salary_service.local_date(user, payment.confirmed_at or payment.received_at)
    return landed < expected_date_for_month(landed.year, landed.month, user.expected_salary_day)


def on_salary_confirmed(
    session: Session,
    user: User,
    payment: SalaryPayment | None = None,
    trigger: str = "automatic",
) -> SplitExecution | None:
    """Splits the salary automatically when it lands on or after the salary day.

    Once a month: the first credit on or after the customer's salary day splits; credits before
    it (BEFORE_SALARY_DAY) and after the month's split (CYCLE_ALREADY_SPLIT) wait for Run Now.
    Admin test pay-ins split whatever the date; the demo account's test salary ("demo") splits
    every time, whatever the date or how often it's paid this month. When `payment` is given, the
    reason a split didn't run is kept on it. Never raises: what can't be split now stays in the
    salary account for Run Now. The caller commits.
    """
    reason: str | None = None
    if not can_execute_for(session, user).allowed:
        reason = "NOT_ELIGIBLE"
    elif not rules.active_rules(session, user.id):
        reason = "NO_ACTIVE_RULES"
    elif payment is not None and trigger == "automatic" and before_salary_day(user, payment):
        reason = "BEFORE_SALARY_DAY"
    elif (
        payment is not None
        and trigger != "demo"
        and cycle_already_split(session, user.id, pay_cycle(payment))
    ):
        reason = "CYCLE_ALREADY_SPLIT"
    if reason is not None:
        if payment is not None:
            payment.auto_split_skipped_reason = reason
        return None
    try:
        with session.begin_nested():
            return engine.execute(session, user, trigger=trigger)
    except (AppError, IntegrityError) as error:
        # IntegrityError: another delivery split this pay cycle at the same moment
        # (uq_split_executions_auto_cycle); this one waits for Run Now like any later credit.
        code = error.code if isinstance(error, AppError) else "CYCLE_ALREADY_SPLIT"
        logger.info("Automatic split skipped for a user: %s", code)
        if payment is not None:
            payment.auto_split_skipped_reason = code
        return None


def has_active_rule(session: Session, user_id: UUID) -> bool:
    return rules.has_active_rule(session, user_id)
