"""Historical ledger balances agree with the balances post_journal keeps."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ledger.models import LedgerEntry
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
