"""Wallet balances, activity and moving money back to the salary account (FR-09 to FR-11)."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.modules.ledger.models import LedgerAccount, LedgerEntry, LedgerJournal
from app.modules.ledger.service import create_account
from app.modules.salary_account.models import SalaryAccount
from app.modules.split_rules.service import linked_rule_for
from app.modules.users.eligibility import Action, build_snapshot, evaluate
from app.modules.users.models import User
from app.modules.users.policy import Decision, check_financial_action
from app.modules.wallets.models import Wallet
from app.modules.wallets.schemas import (
    ActivityItem,
    ActivityPage,
    MoveAllowanceOut,
    WalletOut,
    WalletSummaryOut,
)

MOVE_KIND = "wallet_to_salary"


def reference(journal_id: UUID) -> str:
    return f"PS-{journal_id.hex[:12].upper()}"


def mask(account_number: str | None) -> str:
    return f"******{account_number[-4:]}" if account_number else ""


def get_owned(session: Session, user: User, wallet_id: UUID) -> Wallet:
    wallet = session.scalar(select(Wallet).where(Wallet.id == wallet_id, Wallet.user_id == user.id))
    if wallet is None:
        raise AppError("NOT_FOUND", "Wallet not found.", 404)
    return wallet


def ledger_account(session: Session, wallet: Wallet, lock: bool = False) -> LedgerAccount:
    query = select(LedgerAccount).where(LedgerAccount.id == wallet.ledger_account_id)
    account = session.scalar(query.with_for_update() if lock else query)
    if account is None:
        raise AppError("LEDGER_MISSING", "Wallet ledger account is missing.", 500)
    return account


def balance(session: Session, wallet: Wallet) -> int:
    return ledger_account(session, wallet).balance_minor


def progress(balance_minor: int, target_minor: int | None) -> float | None:
    return round(balance_minor / target_minor * 100, 1) if target_minor else None


def summary(session: Session, wallet: Wallet) -> WalletSummaryOut:
    available = balance(session, wallet)
    return WalletSummaryOut(
        id=wallet.id,
        name=wallet.name,
        category=wallet.category,
        target_amount_minor=wallet.target_amount_minor,
        available_balance_minor=available,
        progress_percent=progress(available, wallet.target_amount_minor),
        linked_rule=linked_rule_for(session, "wallet", wallet.id),  # type: ignore[arg-type]
        archived_at=wallet.archived_at,
        created_at=wallet.created_at,
    )


def _totals(session: Session, account_id: UUID) -> tuple[int, int]:
    """(money in, money moved back to salary) for a wallet's ledger account."""
    allocated = session.scalar(
        select(func.coalesce(func.sum(LedgerEntry.amount_minor), 0)).where(
            LedgerEntry.account_id == account_id, LedgerEntry.side == "C"
        )
    )
    moved = session.scalar(
        select(func.coalesce(func.sum(LedgerEntry.amount_minor), 0))
        .join(LedgerJournal, LedgerJournal.id == LedgerEntry.journal_id)
        .where(
            LedgerEntry.account_id == account_id,
            LedgerEntry.side == "D",
            LedgerJournal.kind == MOVE_KIND,
        )
    )
    return int(allocated or 0), int(moved or 0)


def move_allowance(
    session: Session, user: User, wallet: Wallet, available: int
) -> MoveAllowanceOut:
    """Whether "Move to Salary Account" can be offered for this wallet right now."""
    if not get_settings().wallet_to_salary_enabled:
        return MoveAllowanceOut(
            allowed=False,
            reason_code="FEATURE_UNAVAILABLE",
            message="Moving money to your salary account isn't available yet.",
        )
    eligibility = evaluate(build_snapshot(session, user))
    if not eligibility.allowed[Action.move_wallet_to_salary]:
        denial = eligibility.denials[Action.move_wallet_to_salary]
        return MoveAllowanceOut(
            allowed=False, reason_code=denial.reason_code.value, message=denial.message
        )
    if wallet.archived_at is not None:
        return MoveAllowanceOut(
            allowed=False, reason_code="WALLET_ARCHIVED", message="This wallet has been removed."
        )
    if available <= 0:
        return MoveAllowanceOut(
            allowed=False, reason_code="INSUFFICIENT_FUNDS", message="This wallet is empty."
        )
    return MoveAllowanceOut(allowed=True)


def detail(session: Session, user: User, wallet: Wallet) -> WalletOut:
    base = summary(session, wallet)
    allocated, moved = _totals(session, wallet.ledger_account_id)
    return WalletOut(
        **base.model_dump(),
        description=wallet.description,
        currency=wallet.currency,
        pending_minor=0,
        total_allocated_minor=allocated,
        total_moved_to_salary_minor=moved,
        can_move_to_salary=move_allowance(session, user, wallet, base.available_balance_minor),
    )


ACTIVITY_DESCRIPTIONS = {MOVE_KIND: "Moved to salary account", "split": "Split from salary"}


def activity(session: Session, wallet: Wallet, cursor: str | None, limit: int) -> ActivityPage:
    """Ledger entries on the wallet, newest first. The cursor is the last entry id seen."""
    query = (
        select(LedgerEntry, LedgerJournal)
        .join(LedgerJournal, LedgerJournal.id == LedgerEntry.journal_id)
        .where(LedgerEntry.account_id == wallet.ledger_account_id)
        .order_by(LedgerEntry.id.desc())
        .limit(limit + 1)
    )
    if cursor:
        try:
            query = query.where(LedgerEntry.id < int(cursor))
        except ValueError:
            raise AppError("INVALID_CURSOR", "The page cursor is not valid.", 422) from None
    rows = session.execute(query).all()
    items = [
        ActivityItem(
            id=str(journal.id),
            reference=reference(journal.id),
            type=journal.kind,
            status="successful",
            amount_minor=entry.amount_minor,
            direction="in" if entry.side == "C" else "out",
            description=journal.description or ACTIVITY_DESCRIPTIONS.get(journal.kind),
            created_at=entry.created_at,
        )
        for entry, journal in rows[:limit]
    ]
    next_cursor = str(rows[limit - 1][0].id) if len(rows) > limit else None
    return ActivityPage(items=items, next_cursor=next_cursor)


def salary_account(session: Session, user: User) -> SalaryAccount | None:
    return session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))


def salary_ledger(session: Session, account: SalaryAccount) -> LedgerAccount:
    """The salary account's ledger account, created the first time money moves into it."""
    if account.ledger_account_id:
        existing = session.get(LedgerAccount, account.ledger_account_id)
        if existing:
            return existing
    created = create_account(session, f"salary:{account.id}", "salary", account.user_id)
    account.ledger_account_id = created.id
    session.flush()
    return created


def check_move(
    session: Session, user: User, wallet: Wallet, amount_minor: int, source: LedgerAccount
) -> Decision:
    if wallet.archived_at is not None:
        return Decision(False, "WALLET_ARCHIVED", "This wallet has been removed.")
    return check_financial_action(
        session, user, Action.move_wallet_to_salary, amount_minor, source_account=source
    )


def require_feature() -> None:
    if not get_settings().wallet_to_salary_enabled:
        raise AppError(
            "FEATURE_UNAVAILABLE", "Moving money to your salary account isn't available.", 404
        )


def move_key(user: User, idempotency_key: str) -> str:
    return f"{MOVE_KIND}:{user.id}:{idempotency_key}"


def now() -> datetime:
    return datetime.now(UTC)
