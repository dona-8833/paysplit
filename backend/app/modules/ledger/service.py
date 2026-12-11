from datetime import datetime
from uuid import UUID

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.modules.ledger.models import LedgerAccount, LedgerEntry, LedgerJournal


def create_account(
    session: Session, code: str, kind: str, owner_user_id=None, wallet_id=None
) -> LedgerAccount:
    account = LedgerAccount(
        code=code, kind=kind, normal_side="credit", owner_user_id=owner_user_id, wallet_id=wallet_id
    )
    session.add(account)
    session.flush()
    return account


def post_journal(
    session: Session,
    kind: str,
    idempotency_key: str,
    lines: list[tuple[LedgerAccount, str, int]],
    description: str = "",
) -> LedgerJournal:
    existing = session.scalar(
        select(LedgerJournal).where(LedgerJournal.idempotency_key == idempotency_key)
    )
    if existing:
        return existing
    if sum(amount if side == "C" else -amount for _, side, amount in lines) != 0 or any(
        amount <= 0 for _, _, amount in lines
    ):
        raise AppError("LEDGER_UNBALANCED", "Ledger journal is not balanced.", 500)
    journal = LedgerJournal(kind=kind, idempotency_key=idempotency_key, description=description)
    session.add(journal)
    session.flush()
    for account, side, amount in lines:
        account.balance_minor += amount if side == "C" else -amount
        session.add(
            LedgerEntry(
                journal_id=journal.id,
                account_id=account.id,
                side=side,
                amount_minor=amount,
                currency=account.currency,
            )
        )
    session.flush()
    return journal


def get_balance(session: Session, account_id) -> int:
    account = session.get(LedgerAccount, account_id)
    return account.balance_minor if account else 0


def entry_side(normal_side: str) -> str:
    """An account's normal side ("credit"/"debit", or already "C"/"D") as an entry side."""
    side = normal_side.strip().upper()[:1]
    if side not in {"C", "D"}:
        raise ValueError(f"Unknown ledger side: {normal_side!r}")
    return side


def get_balance_at(session: Session, account_id: UUID, at_utc: datetime) -> int:
    """Compute historical balance from entries; never trust a cached current balance.

    Entries record their side as "C"/"D" while accounts store normal_side as "credit"/"debit":
    entries on the normal side add to the balance, the others subtract.
    """
    account = session.get(LedgerAccount, account_id)
    if account is None:
        return 0
    signed = case(
        (LedgerEntry.side == entry_side(account.normal_side), LedgerEntry.amount_minor),
        else_=-LedgerEntry.amount_minor,
    )
    return int(
        session.scalar(
            select(func.coalesce(func.sum(signed), 0)).where(
                LedgerEntry.account_id == account_id, LedgerEntry.created_at < at_utc
            )
        )
        or 0
    )


def list_account_entries(
    session: Session, account_id: UUID, start_utc: datetime, end_utc: datetime, limit: int
) -> list[dict[str, object]]:
    rows = session.execute(
        select(LedgerEntry, LedgerJournal)
        .join(LedgerJournal, LedgerJournal.id == LedgerEntry.journal_id)
        .where(
            LedgerEntry.account_id == account_id,
            LedgerEntry.created_at >= start_utc,
            LedgerEntry.created_at < end_utc,
        )
        .order_by(LedgerEntry.created_at, LedgerEntry.id)
        .limit(limit)
    ).all()
    return [
        {
            "entry_id": entry.id,
            "journal_id": journal.id,
            "journal_kind": journal.kind,
            "side": entry.side,
            "amount_minor": entry.amount_minor,
            "created_at": entry.created_at,
            "transaction_id": journal.transaction_id,
        }
        for entry, journal in rows
    ]


def get_user_wallet_balances(session: Session, user_id: UUID) -> list[dict[str, object]]:
    from app.modules.wallets.models import Wallet

    rows = session.execute(
        select(Wallet.id, func.coalesce(LedgerAccount.balance_minor, 0))
        .join(LedgerAccount, LedgerAccount.id == Wallet.ledger_account_id)
        .where(Wallet.user_id == user_id)
        .order_by(Wallet.id)
    ).all()
    return [{"wallet_id": wallet_id, "balance_minor": int(balance)} for wallet_id, balance in rows]


def get_user_flows(
    session: Session, user_id: UUID, start_utc: datetime, end_utc: datetime
) -> dict[str, int]:
    """Aggregate journal flows in one SQL query, including system payout journals via linkage."""
    from app.modules.transactions.models import Transaction

    amount = func.coalesce(func.sum(LedgerEntry.amount_minor), 0)
    rows = session.execute(
        select(LedgerJournal.kind, amount)
        .select_from(LedgerJournal)
        .join(LedgerEntry, LedgerEntry.journal_id == LedgerJournal.id)
        .outerjoin(Transaction, Transaction.id == LedgerJournal.transaction_id)
        .outerjoin(LedgerAccount, LedgerAccount.id == LedgerEntry.account_id)
        .where(LedgerJournal.posted_at >= start_utc, LedgerJournal.posted_at < end_utc)
        .where(or_(LedgerAccount.owner_user_id == user_id, Transaction.user_id == user_id))
        .group_by(LedgerJournal.kind)
    ).all()
    return {str(kind): int(total) for kind, total in rows}
