"""The split engine (FR-18, FR-19): plans and runs the active rules over unsplit salary.

Rules (business rules 9.2 and 9.4):
- A percentage is of the confirmed salary being split, never of a salary the customer typed in
  and never of what earlier rules left.
- An automatic split (salary day, admin pay-in) moves only the confirmed salary that hasn't been
  split yet (never more than the salary account holds).
- Run Now splits whatever the salary account holds: new salary, a remainder, money moved back
  from a wallet or any other credit. Each rule is checked against that balance; with nothing in
  the account there is nothing to split (NO_UNALLOCATED_FUNDS).
- Rules run in priority order, then creation order. Each rule is checked against what is left:
  a rule that doesn't fit is skipped whole (INSUFFICIENT_FUNDS, with what it asked for and what
  was available), never paid in part, and lower-priority rules still run.
- A split where every rule moved money is "successful"; one where some rule was skipped is
  "partially_completed". What no rule takes stays in the salary account.
- Each allocation to a wallet is one balanced ledger journal from the salary account. Bank
  transfers to beneficiaries are booked the same way: the share leaves the salary account at
  once. By default the transfer is recorded as successful (nothing is sent to a bank). With
  PAYOUTS_MODE=provider it is pending until the payments provider confirms it (app/modules/payouts).
"""

import base64
import hashlib
import hmac
import json
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.modules.ledger.models import LedgerAccount
from app.modules.ledger.service import post_journal
from app.modules.notifications import money as money_emails
from app.modules.payouts import service as payouts
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryAccount, SalaryPayment
from app.modules.split_rules import service as rules
from app.modules.split_rules.models import SplitRule
from app.modules.split_rules.readiness import destination_reason
from app.modules.split_rules.service import Destination
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.transactions.service import new_transaction
from app.modules.users.models import User
from app.modules.wallets.models import Wallet

SPLIT_KIND = "split"
INSUFFICIENT_FUNDS = "INSUFFICIENT_FUNDS"


def now() -> datetime:
    return datetime.now(UTC)


@dataclass
class PlannedAllocation:
    position: int
    rule: SplitRule
    destination: Destination
    requested_minor: int
    available_before_minor: int
    outcome: str  # allocate | transfer | skip
    reason_code: str | None = None
    reason_message: str | None = None


@dataclass
class Plan:
    payments: list[SalaryPayment]
    base_minor: int
    available_minor: int
    allocations: list[PlannedAllocation] = field(default_factory=list)

    @property
    def required_minor(self) -> int:
        """What the rules that fit ask for in total (never more than is available)."""
        return sum(a.requested_minor for a in self.allocations if a.outcome != "skip")

    @property
    def received_minor(self) -> int:
        """The confirmed salary this split uses."""
        return sum(p.amount_minor for p in self.payments)

    @property
    def short_rules(self) -> list[PlannedAllocation]:
        """Rules skipped because what was left couldn't cover them."""
        return [a for a in self.allocations if a.reason_code == INSUFFICIENT_FUNDS]

    @property
    def allocated_minor(self) -> int:
        return self.required_minor

    @property
    def remaining_minor(self) -> int:
        return self.available_minor - self.allocated_minor

    def fingerprint(self) -> str:
        """Changes whenever the payments, the rules or the money available change."""
        material = {
            "payments": sorted(str(p.id) for p in self.payments),
            "rules": [[str(a.rule.id), a.rule.version] for a in self.allocations],
            "available": self.available_minor,
        }
        return hashlib.sha256(json.dumps(material, sort_keys=True).encode()).hexdigest()


def active_salary_account(session: Session, user: User) -> SalaryAccount | None:
    account = session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    return account if account is not None and account.status == "active" else None


def salary_ledger(session: Session, account: SalaryAccount, lock: bool = False) -> LedgerAccount:
    ledger = salary_service.ledger_for(session, account)
    if lock:
        session.flush()  # sessions don't autoflush; the re-read below must not discard changes
        locked = session.scalar(
            select(LedgerAccount)
            .where(LedgerAccount.id == ledger.id)
            .with_for_update()
            # Re-read after locking: the row may already be in the session with an older balance.
            .execution_options(populate_existing=True)
        )
        assert locked is not None
        return locked
    return ledger


def unsplit_payments(session: Session, user_id: UUID, lock: bool = False) -> list[SalaryPayment]:
    query = (
        select(SalaryPayment)
        .where(
            SalaryPayment.user_id == user_id,
            SalaryPayment.status == "confirmed",
            SalaryPayment.split_status == "unsplit",
        )
        .order_by(SalaryPayment.confirmed_at, SalaryPayment.id)
    )
    return list(session.scalars(query.with_for_update() if lock else query).all())


def last_salary_minor(session: Session, user_id: UUID) -> int | None:
    return session.scalar(
        select(SalaryPayment.amount_minor)
        .where(SalaryPayment.user_id == user_id, SalaryPayment.status == "confirmed")
        .order_by(SalaryPayment.confirmed_at.desc(), SalaryPayment.id.desc())
        .limit(1)
    )


def percentage_base(session: Session, user: User, payments: list[SalaryPayment]) -> int:
    """What percentage rules are a share of: the confirmed salary being split. With nothing to
    split (a preview with no new salary) the last confirmed salary stands in; the monthly salary
    the customer typed in is never used."""
    if payments:
        return sum(p.amount_minor for p in payments)
    return last_salary_minor(session, user.id) or 0


def make_plan(
    session: Session,
    user: User,
    payments: list[SalaryPayment],
    active: list[SplitRule],
    balance_minor: int,
    *,
    whole_balance: bool = False,
) -> Plan:
    """What a split would do now. `whole_balance` (Run Now): everything the salary account holds
    can move. Otherwise (automatic splits) only the unsplit salary, and never more than the
    account holds (`balance_minor`)."""
    base = percentage_base(session, user, payments)
    unsplit = sum(p.amount_minor for p in payments)
    available = balance_minor if whole_balance else min(balance_minor, unsplit)
    plan = Plan(payments, base, max(0, available))
    left = plan.available_minor
    for position, rule in enumerate(active, start=1):
        destination = rules.resolve_destination(
            session, user.id, rule.destination_type, rule.destination_id
        ) or Destination(rule.destination_type, rule.destination_id, "Removed", "other", None, True)
        requested = rules.requested_minor(rule, base)
        entry = PlannedAllocation(position, rule, destination, requested, max(0, left), "skip")
        blocked = destination_reason(destination)
        if blocked is not None:
            entry.reason_code, entry.reason_message = blocked.code, blocked.message
        elif requested <= 0:
            entry.reason_code = "AMOUNT_TOO_SMALL"
            entry.reason_message = "This share of the salary rounds down to nothing."
        elif requested > left:
            # Skipped whole, never paid in part; later rules may still fit.
            entry.reason_code = INSUFFICIENT_FUNDS
            entry.reason_message = (
                f"Needed {naira(requested)}, but only {naira(max(0, left))} was left."
            )
        else:
            entry.outcome = "allocate" if destination.type == "wallet" else "transfer"
            left -= requested
        plan.allocations.append(entry)
    return plan


def no_new_salary() -> AppError:
    return AppError(
        "NO_UNALLOCATED_FUNDS", "There's no money in your salary account to split.", 409
    )


def insufficient_funds(plan: Plan) -> AppError:
    """No rule fits in the new salary, so nothing moves."""
    smallest = min(a.requested_minor for a in plan.short_rules)
    return AppError(
        INSUFFICIENT_FUNDS,
        f"Your new salary of {naira(plan.available_minor)} doesn't cover any of your rules "
        f"(the smallest needs {naira(smallest)}). Nothing was moved.",
        409,
        details={
            "salary_balance_minor": plan.available_minor,
            "required_minor": smallest,
            "shortfall_minor": smallest - plan.available_minor,
        },
    )


def naira(minor: int) -> str:
    whole, kobo = divmod(minor, 100)
    return f"₦{whole:,}" + (f".{kobo:02d}" if kobo else "")


# Run Now preview tokens: signed, short-lived, and bound to the user and the plan's fingerprint.


def _sign(payload: bytes) -> str:
    key = get_settings().jwt_secret.encode()
    return (
        base64.urlsafe_b64encode(hmac.new(key, payload, hashlib.sha256).digest())
        .decode()
        .rstrip("=")
    )


def issue_token(user: User, plan: Plan) -> tuple[str, datetime]:
    expires = now() + timedelta(seconds=get_settings().run_now_preview_ttl_seconds)
    payload = json.dumps(
        {
            "u": str(user.id),
            "f": plan.fingerprint(),
            "p": sorted(str(p.id) for p in plan.payments),
            "x": int(expires.timestamp()),
        },
        separators=(",", ":"),
    ).encode()
    body = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    return f"{body}.{_sign(payload)}", expires


@dataclass(frozen=True)
class PreviewToken:
    fingerprint: str
    payment_ids: list[str]


def read_token(user: User, token: str) -> PreviewToken:
    invalid = AppError(
        "INVALID_PREVIEW",
        "This preview isn't valid. Please review again.",
        422,
        fields={"preview_token": "Invalid preview."},
    )
    try:
        body, signature = token.split(".", 1)
        payload = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))
        data = json.loads(payload)
    except (ValueError, json.JSONDecodeError):
        raise invalid from None
    if not hmac.compare_digest(signature, _sign(payload)) or data.get("u") != str(user.id):
        raise invalid
    if int(data.get("x", 0)) < int(now().timestamp()):
        raise AppError("PREVIEW_EXPIRED", "This preview has expired. Please review again.", 409)
    return PreviewToken(str(data.get("f")), list(data.get("p", [])))


# Running a split


def _status(allocations: list[SplitAllocation]) -> str:
    """successful when every rule moved its money; partially_completed when some rule was
    skipped or failed while others moved money; failed when none did."""
    statuses = {a.status for a in allocations}
    if "pending" in statuses:
        return "pending"
    if statuses - {"successful"}:
        return "partially_completed" if "successful" in statuses else "failed"
    return "successful"


def _check_allowed(session: Session, user: User, trigger: str) -> None:
    """The engine checks eligibility (KYC approved, salary account active, not closing) itself,
    so no caller, now or later, can move money for a user who may not split."""
    from app.modules.users.eligibility import Action
    from app.modules.users.policy import assert_allowed, check_financial_action

    action = Action.run_split_now if trigger == "manual" else Action.execute_split
    assert_allowed(check_financial_action(session, user, action))


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def execute(
    session: Session,
    user: User,
    *,
    trigger: str,
    idempotency_key: str | None = None,
    preview: PreviewToken | None = None,
) -> SplitExecution:
    """Runs the active rules over the unsplit salary. The caller commits."""
    _check_allowed(session, user, trigger)
    account = active_salary_account(session, user)
    if account is None:
        raise AppError("ACTION_RESTRICTED", "Your salary account isn't active.", 403)
    salary = salary_ledger(session, account, lock=True)
    payments = unsplit_payments(session, user.id, lock=True)
    if preview is not None:
        current = {str(p.id) for p in payments}
        if not set(preview.payment_ids) <= current:
            raise AppError("FUNDS_ALREADY_ALLOCATED", "This salary has already been split.", 409)
    active = rules.active_rules(session, user.id)
    if not active:
        raise AppError("NO_ACTIVE_RULES", "Activate a split rule first.", 409)
    manual = trigger == "manual"
    plan = make_plan(session, user, payments, active, salary.balance_minor, whole_balance=manual)
    if preview is not None and plan.fingerprint() != preview.fingerprint:
        raise AppError("PREVIEW_STALE", "Something changed. Please review again.", 409)
    if plan.available_minor <= 0 or (not manual and not payments):
        raise no_new_salary()
    if plan.required_minor == 0:
        if plan.short_rules:
            raise insufficient_funds(plan)
        raise AppError(
            "NOTHING_TO_SPLIT", "None of your active rules can move money right now.", 409
        )

    execution_id = uuid4()
    executed_at = now()
    # As UTC: SQLite hands back naive datetimes, while payments made in this session are aware.
    latest = max((_as_utc(p.confirmed_at or p.received_at) for p in payments), default=executed_at)
    execution = SplitExecution(
        id=execution_id,
        user_id=user.id,
        reference=f"PS-SPL-{execution_id.hex[:12].upper()}",
        trigger=trigger,
        idempotency_key=idempotency_key,
        status="processing",
        pay_cycle=salary_service.local_month(user, latest),
        # The confirmed salary received; allocated and remaining are kept apart below.
        salary_amount_minor=plan.received_minor,
        available_minor=plan.available_minor,
        allocated_wallets_minor=0,
        transferred_beneficiaries_minor=0,
        pending_minor=0,
        remaining_minor=plan.available_minor,
        executed_at=executed_at,
    )
    session.add(execution)
    session.flush()

    rows: list[SplitAllocation] = []
    # (wallet, allocation, balance before, balance after) for each wallet this split paid into.
    filled: list[tuple[UUID, UUID, int, int]] = []
    for planned in plan.allocations:
        rule, destination = planned.rule, planned.destination
        row = SplitAllocation(
            id=uuid4(),
            execution_id=execution.id,
            position=planned.position,
            priority=rule.priority,
            rule_id=rule.id,
            rule_name=rule.name,
            destination_type=destination.type,
            destination_id=destination.id,
            destination_name=destination.name,
            destination_category=destination.category,
            destination_masked=destination.masked_account,
            method=rule.method,
            value=rules.rule_value(rule),
            requested_minor=planned.requested_minor,
            actual_minor=0,
            available_before_minor=planned.available_before_minor,
            status="skipped",
            reason_code=planned.reason_code,
            reason_message=planned.reason_message,
        )
        if planned.outcome == "allocate":
            # Locked (after the salary ledger, the same order as every other journal) so a
            # wallet move running at the same time can't overwrite this credit.
            session.flush()
            target = session.scalar(
                select(LedgerAccount)
                .where(LedgerAccount.id == destination.ledger_account_id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
            if target is None:
                raise AppError("LEDGER_MISSING", "Wallet ledger account is missing.", 500)
            balance_before = target.balance_minor
            journal = post_journal(
                session,
                SPLIT_KIND,
                f"{SPLIT_KIND}:{execution.id}:{rule.id}",
                [(salary, "D", planned.requested_minor), (target, "C", planned.requested_minor)],
                description=f"Split from salary: {rule.name}",
            )
            row.status, row.actual_minor = "successful", planned.requested_minor
            row.ledger_journal_id, row.transaction_status = journal.id, "successful"
            session.add(row)
            session.flush()
            transaction = new_transaction(
                session,
                user_id=user.id,
                type="wallet_allocation"
                if destination.type == "wallet"
                else "beneficiary_transfer",
                status="successful",
                direction="internal" if destination.type == "wallet" else "out",
                description=(
                    f"To {destination.name} wallet"
                    if destination.type == "wallet"
                    else f"Transfer to {destination.name}"
                ),
                source_label="Salary account",
                destination_label=(
                    f"{destination.name} "
                    f"{'wallet' if destination.type == 'wallet' else 'beneficiary'}"
                ),
                destination_category=destination.category,
                source_type="salary_account",
                destination_type=destination.type,
                destination_id=destination.id,
                amount_minor=planned.requested_minor,
                split_execution_id=execution.id,
                split_allocation_id=row.id,
                split_rule_id=rule.id,
                completed_at=journal.posted_at,
            )
            journal.transaction_id = transaction.id
            execution.allocated_wallets_minor += planned.requested_minor
            if destination.type == "wallet":
                filled.append((destination.id, row.id, balance_before, target.balance_minor))
        elif planned.outcome == "transfer":
            # With PAYOUTS_MODE=provider the transfer is pending until the provider confirms it.
            # Otherwise (the default) it is booked as done: the share leaves the salary account
            # and the transfer is recorded as successful, with nothing sent to a bank.
            via_provider = payouts.enabled()
            outcome = "pending" if via_provider else "successful"
            journal = payouts.book(
                session,
                salary,
                f"{SPLIT_KIND}:{execution.id}:{rule.id}",
                planned.requested_minor,
                f"Split from salary: {rule.name}",
            )
            row.status, row.actual_minor = outcome, planned.requested_minor
            row.ledger_journal_id, row.transaction_status = journal.id, outcome
            session.add(row)
            session.flush()
            transaction = new_transaction(
                session,
                user_id=user.id,
                type="beneficiary_transfer",
                status=outcome,
                direction="out",
                description=f"Transfer to {destination.name}",
                source_label="Salary account",
                destination_label=f"{destination.name} beneficiary",
                destination_category=destination.category,
                source_type="salary_account",
                destination_type=destination.type,
                destination_id=destination.id,
                amount_minor=planned.requested_minor,
                split_execution_id=execution.id,
                split_allocation_id=row.id,
                split_rule_id=rule.id,
                completed_at=None if via_provider else journal.posted_at,
            )
            journal.transaction_id = transaction.id
            if via_provider:
                execution.pending_minor += planned.requested_minor
                payouts.send_after_commit(session, transaction.id)
            else:
                execution.transferred_beneficiaries_minor += planned.requested_minor
        session.add(row)
        rows.append(row)

    execution.remaining_minor = (
        execution.available_minor
        - execution.allocated_wallets_minor
        - execution.transferred_beneficiaries_minor
        - execution.pending_minor
    )
    execution.status = _status(rows)
    for payment in payments:
        payment.split_status = "split"
        payment.split_execution_id = execution.id
    session.flush()
    moved = [row for row in rows if row.status == "successful"]
    money_emails.split_completed(
        session,
        user,
        execution.id,
        [(row.destination_type, row.destination_name, row.actual_minor) for row in moved],
        execution.remaining_minor,
        executed_at,
    )
    for wallet_id, allocation_id, before, after in filled:
        wallet = session.get(Wallet, wallet_id)
        goal = wallet.target_amount_minor if wallet is not None else None
        # Once, as the balance crosses the target; again only if it drops below and refills.
        if wallet is not None and goal and before < goal <= after:
            money_emails.wallet_target_reached(
                session, user, allocation_id, wallet.name, goal, after, executed_at
            )
    for row in moved:
        if row.destination_type == "beneficiary":
            money_emails.transfer_receipt(
                session, user, row.id, row.destination_name, row.actual_minor, executed_at
            )
    return execution
