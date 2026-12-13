"""Historical ledger balances agree with the balances post_journal keeps."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.modules.ledger.models import LedgerAccount, LedgerEntry
from app.modules.ledger.service import create_account, entry_side, get_balance_at, post_journal


def test_balance_at_matches_the_cached_balance_and_ignores_later_entries(
    db_session: Session,
) -> None:
    salary = create_account(db_session, f"salary:{uuid4()}", "salary")
    wallet = create_account(db_session, f"wallet:{uuid4()}", "wallet")
    income = create_account(db_session, f"income:{uuid4()}", "external")
    post_journal(db_session, "salary", "j1", [(income, "D", 500_00), (salary, "C", 500_00)])
    post_journal(db_session, "split", "j2", [(salary, "D", 200_00), (wallet, "C", 200_00)])
    db_session.commit()

    after = datetime.now(UTC) + timedelta(seconds=1)
    assert get_balance_at(db_session, salary.id, after) == salary.balance_minor == 300_00
    assert get_balance_at(db_session, wallet.id, after) == wallet.balance_minor == 200_00
    assert get_balance_at(db_session, income.id, after) == income.balance_minor == -500_00

    # Move the split into the future: only the salary credit counts before it.
    later = after + timedelta(days=1)
    entries = select(LedgerEntry).where(
        LedgerEntry.account_id == salary.id, LedgerEntry.side == "D"
    )
    for entry in db_session.scalars(entries):
        entry.created_at = later
    db_session.commit()
    assert get_balance_at(db_session, salary.id, after) == 500_00
    assert get_balance_at(db_session, uuid4(), after) == 0


def test_entry_side_accepts_both_spellings() -> None:
    assert entry_side("credit") == entry_side("C") == "C"
    assert entry_side("debit") == entry_side("d") == "D"
    with pytest.raises(ValueError):
        entry_side("sideways")


def test_a_customer_balance_never_goes_below_zero(db_session: Session) -> None:
    """Rule 9.2: a journal that would overdraw a salary or wallet account is refused whole."""
    salary = create_account(db_session, f"salary:{uuid4()}", "salary")
    wallet = create_account(db_session, f"wallet:{uuid4()}", "wallet")
    income = create_account(db_session, f"income:{uuid4()}", "external")
    post_journal(
        db_session, "salary", f"in:{uuid4()}", [(income, "D", 100_00), (salary, "C", 100_00)]
    )
    with pytest.raises(AppError) as refused:
        post_journal(
            db_session, "split", f"out:{uuid4()}", [(salary, "D", 150_00), (wallet, "C", 150_00)]
        )
    assert refused.value.code == "INSUFFICIENT_FUNDS"
    db_session.rollback()


def test_posting_re_reads_a_balance_changed_by_another_session(db_session: Session) -> None:
    """Rule 9.2: a journal applies its change to the stored balance, never to a stale copy, so
    a concurrent write can't be erased."""
    salary = create_account(db_session, f"salary:{uuid4()}", "salary")
    income = create_account(db_session, f"income:{uuid4()}", "external")
    post_journal(
        db_session, "salary", f"a:{uuid4()}", [(income, "D", 100_00), (salary, "C", 100_00)]
    )
    db_session.commit()
    # Another request credits ₦50 behind this session's back.
    db_session.execute(
        update(LedgerAccount)
        .where(LedgerAccount.id == salary.id)
        .values(balance_minor=LedgerAccount.balance_minor + 50_00)
        .execution_options(synchronize_session=False)
    )
    assert salary.balance_minor == 100_00  # this session's copy is stale
    post_journal(db_session, "salary", f"b:{uuid4()}", [(income, "D", 10_00), (salary, "C", 10_00)])
    db_session.commit()
    assert salary.balance_minor == 160_00
