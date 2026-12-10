from sqlalchemy import select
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
