"""Receipts and statements (FR-23) over HTTP."""

import csv
import io
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from split_helpers import add_beneficiary, error, make_user, new_wallet
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.ledger.models import LedgerAccount, LedgerEntry
from app.modules.ledger.service import create_account, post_journal
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryAccount
from app.modules.transactions.documents import naira, wat
from app.modules.transactions.models import Transaction
from app.modules.transactions.service import LAGOS, new_transaction
from app.modules.users.models import User
from app.modules.wallets.models import Wallet

TODAY = datetime.now(LAGOS).date()


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("LIMITS", "{}")


@pytest.fixture
def user(db_session: Session) -> User:
    return make_user(db_session)


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def salary_ledger(db_session: Session, user: User) -> LedgerAccount:
    account = db_session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    assert account is not None
    return salary_service.ledger_for(db_session, account)


def credit_salary(
    db_session: Session, user: User, amount: int, description: str = "Salary"
) -> Transaction:
    """A salary credit in the ledger, with its transaction record."""
    ledger = salary_ledger(db_session, user)
    income = create_account(db_session, f"test-income:{uuid4()}", "external")
    income.balance_minor = amount
    journal = post_journal(
        db_session, "salary", f"salary:{uuid4()}", [(income, "D", amount), (ledger, "C", amount)]
    )
    row = new_transaction(
        db_session,
        user_id=user.id,
        type="salary_credit",
        status="successful",
        direction="in",
        description=description,
        source_label="Acme Ltd",
        destination_label="Salary account",
        source_type="external",
        destination_type="salary_account",
        amount_minor=amount,
        provider_reference="NIP-123",
        completed_at=datetime.now(UTC),
    )
    journal.transaction_id = row.id
    db_session.commit()
    return row


def transfer(db_session: Session, user: User, status: str = "successful") -> Transaction:
    person = add_beneficiary(db_session, user.id)
    row = new_transaction(
        db_session,
        user_id=user.id,
        type="beneficiary_transfer",
        status=status,
        direction="out",
        description="Transfer to Mum",
        source_label="Salary account",
        destination_label="Mum",
        source_type="salary_account",
        destination_type="beneficiary",
        destination_id=person.id,
        amount_minor=25_000_00,
        fee_minor=10_75,
    )
    db_session.commit()
    return row


# Receipts


def test_receipt_for_a_successful_transfer_masks_accounts(
    api: TestClient, db_session: Session, user: User
) -> None:
    row = transfer(db_session, user)
    response = api.get(f"/api/v1/transactions/{row.id}/receipt")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["title"] == "Transfer receipt"
    assert body["reference"] == row.reference
    assert body["receipt_number"].startswith("PS-RCT-")
    assert (body["amount_minor"], body["fee_minor"], body["total_minor"]) == (
        25_000_00,
        10_75,
        25_010_75,
    )
    assert body["source"] == {"label": "Salary account", "masked_account": "******5678"}
    assert body["destination"] == {
        "label": "Mum",
        "masked_account": "******4857",
        "bank_name": "Zenith Bank PLC",
    }
    assert body["issuer"]["name"] == "PaySplit"
    assert body["status_label"] == "Successful"
    assert "9012345678" not in response.text
    assert response.headers["cache-control"] == "no-store"


def test_receipt_pdf_downloads_as_a_file(api: TestClient, db_session: Session, user: User) -> None:
    row = credit_salary(db_session, user, 850_000_00)
    response = api.get(f"/api/v1/transactions/{row.id}/receipt.pdf")
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert (
        response.headers["content-disposition"]
        == f'attachment; filename="paysplit-receipt-{row.reference}.pdf"'
    )
    assert response.content.startswith(b"%PDF-1.4") and response.content.rstrip().endswith(b"%%EOF")
    assert row.reference.encode() in response.content
    assert b"NGN 850,000.00" in response.content
    assert b"9012345678" not in response.content


def test_no_receipt_until_successful(api: TestClient, db_session: Session, user: User) -> None:
    row = transfer(db_session, user, status="pending")
    for path in ("receipt", "receipt.pdf"):
        response = api.get(f"/api/v1/transactions/{row.id}/{path}")
        assert response.status_code == 409
        assert error(response)["code"] == "RECEIPT_NOT_AVAILABLE"


def test_receipts_are_private(api: TestClient, db_session: Session) -> None:
    other = make_user(db_session)
    row = transfer(db_session, other)
    assert api.get(f"/api/v1/transactions/{row.id}/receipt").status_code == 404
    assert api.get(f"/api/v1/transactions/{row.id}/receipt.pdf").status_code == 404


# Statements


def statement(api: TestClient, **params: str):  # type: ignore[no-untyped-def]
    query = {
        "account": "salary",
        "from": TODAY.replace(day=1).isoformat(),
        "to": TODAY.isoformat(),
        "format": "csv",
    }
    return api.get("/api/v1/transactions/statement", params={**query, **params})


def test_salary_statement_csv_has_balances_and_running_lines(
    api: TestClient, db_session: Session, user: User
) -> None:
    credit_salary(db_session, user, 500_000_00, description='=HYPERLINK("x")')
    credit_salary(db_session, user, 100_000_00)
    response = statement(api)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/csv")
    start = TODAY.replace(day=1).isoformat()
    assert response.headers["content-disposition"] == (
        f'attachment; filename="paysplit-statement-{start}-to-{TODAY.isoformat()}.csv"'
    )
    rows = list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert rows[1] == ["Account", "Salary account", "******5678"]
    assert rows[3][-1] == "Africa/Lagos (WAT)"
    assert rows[4] == ["Opening balance (NGN)", "0.00"]
    assert rows[5] == ["Closing balance (NGN)", "600000.00"]
    lines = rows[8:]
    assert [line[4:] for line in lines] == [
        ["500000.00", "", "500000.00"],
        ["100000.00", "", "600000.00"],
    ]
    # Free text can't run as a spreadsheet formula.
    assert lines[0][2] == '\'=HYPERLINK("x")'


def test_wallet_statement_pdf(api: TestClient, db_session: Session, user: User) -> None:
    wallet = new_wallet(api)
    response = statement(api, account=f"wallet:{wallet['id']}", format="pdf")
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF-1.4")
    assert b"Rent wallet" in response.content
    assert b"No transactions in this period." in response.content


def test_statement_ranges_are_checked(api: TestClient) -> None:
    tomorrow = (TODAY + timedelta(days=1)).isoformat()
    cases = [
        {"to": tomorrow},
        {"from": TODAY.isoformat(), "to": (TODAY - timedelta(days=1)).isoformat()},
        {"from": (TODAY - timedelta(days=400)).isoformat()},
    ]
    for params in cases:
        response = statement(api, **params)
        assert response.status_code == 422, params
        assert error(response)["code"] == "STATEMENT_RANGE_INVALID"


def test_statement_accounts_must_be_the_users(api: TestClient, db_session: Session) -> None:
    other = make_user(db_session)
    ledger = create_account(db_session, f"wallet:{uuid4()}", "wallet", other.id)
    theirs = Wallet(user_id=other.id, name="Theirs", category="rent", ledger_account_id=ledger.id)
    db_session.add(theirs)
    db_session.commit()
    response = statement(api, account=f"wallet:{theirs.id}")
    assert response.status_code == 404 and error(response)["code"] == "ACCOUNT_NOT_FOUND"
    assert error(statement(api, account="wallet:not-a-uuid"))["code"] == "ACCOUNT_NOT_FOUND"
    assert statement(api, account="savings").status_code == 422


def test_no_statement_without_a_salary_account(client: TestClient, db_session: Session) -> None:
    pending = make_user(db_session, approved=False)
    token, _ = create_access_token(pending.id, pending.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    response = statement(client)
    assert response.status_code == 404 and error(response)["code"] == "ACCOUNT_NOT_FOUND"


def test_statement_too_large(
    api: TestClient, db_session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    credit_salary(db_session, user, 1_000_00)
    credit_salary(db_session, user, 2_000_00)
    monkeypatch.setenv("STATEMENT_MAX_LINES", "1")
    response = statement(api)
    assert response.status_code == 422
    assert error(response)["code"] == "STATEMENT_TOO_LARGE"


def test_statements_are_rate_limited(api: TestClient) -> None:
    for _ in range(20):
        assert statement(api).status_code == 200
    response = statement(api)
    assert response.status_code == 429
    assert error(response)["code"] == "RATE_LIMITED"
    assert int(response.headers["retry-after"]) > 0


def test_money_and_time_formatting() -> None:
    assert naira(123_456) == "NGN 1,234.56"
    assert naira(-5) == "-NGN 0.05"
    assert wat(datetime(2026, 12, 1, 9, 0, tzinfo=UTC)) == "1 Dec 2026, 10:00 AM WAT"
    assert date.fromisoformat(TODAY.isoformat()) == TODAY


def test_opening_balance_counts_earlier_entries(
    api: TestClient, db_session: Session, user: User
) -> None:

    credit_salary(db_session, user, 300_000_00)
    ledger = salary_ledger(db_session, user)
    earlier = datetime.combine(TODAY.replace(day=1), datetime.min.time(), LAGOS) - timedelta(days=3)
    for entry in db_session.scalars(select(LedgerEntry).where(LedgerEntry.account_id == ledger.id)):
        entry.created_at = earlier
    db_session.commit()
    credit_salary(db_session, user, 50_000_00)

    rows = list(csv.reader(io.StringIO(statement(api).content.decode("utf-8-sig"))))
    assert rows[4] == ["Opening balance (NGN)", "300000.00"]
    assert rows[5] == ["Closing balance (NGN)", "350000.00"]
    assert [line[6] for line in rows[8:]] == ["350000.00"]
