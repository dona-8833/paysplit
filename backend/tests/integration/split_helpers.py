"""Shared setup for the split rule and split API tests."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.beneficiaries.models import Beneficiary
from app.modules.kyc.models import KycVerification
from app.modules.ledger.service import create_account, post_journal
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryAccount, SalaryPayment
from app.modules.users.models import User


def make_user(db_session: Session, approved: bool = True) -> User:
    now = datetime.now(UTC)
    row = User(
        email=f"{uuid4()}@example.com",
        password_hash="x",
        first_name="Ada",
        last_name="Obi",
        country_code="NG",
        phone_e164="+2348034567890",
        expected_salary_day=25,
        email_verified_at=now,
        kyc_status="approved" if approved else "not_started",
    )
    db_session.add(row)
    db_session.flush()
    if approved:
        db_session.add(
            KycVerification(
                user_id=row.id,
                provider="fake",
                country_code="NG",
                workflow_id="test-workflow",
                method="document",
                overall_status="approved",
                identity_status="passed",
                liveness_status="passed",
            )
        )
        db_session.add(
            SalaryAccount(
                user_id=row.id,
                provider="fake",
                account_number="9012345678",
                account_name="Ada Obi",
                bank_name="PaySplit",
                status="active",
                provisioned_at=now,
            )
        )
    db_session.commit()
    return row


def pay_salary(db_session: Session, user_id: UUID, amount_minor: int) -> SalaryPayment:
    """A confirmed salary payment, credited to the salary account's ledger like a real one."""
    db_session.expire_all()
    account = db_session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user_id))
    assert account is not None
    ledger = salary_service.ledger_for(db_session, account)
    income = create_account(db_session, f"test-income:{uuid4()}", "external")
    income.balance_minor = amount_minor
    post_journal(
        db_session,
        "salary",
        f"salary:{uuid4()}",
        [(income, "D", amount_minor), (ledger, "C", amount_minor)],
    )
    payment = SalaryPayment(
        user_id=user_id,
        salary_account_id=account.id,
        provider="fake",
        provider_reference=f"ref-{uuid4()}",
        amount_minor=amount_minor,
        status="confirmed",
        confirmed_at=datetime.now(UTC),
    )
    db_session.add(payment)
    db_session.commit()
    return payment


def add_beneficiary(db_session: Session, user_id: UUID, name: str = "Mum") -> Beneficiary:
    person = Beneficiary(
        user_id=user_id,
        name=name,
        category="family",
        bank_code="057",
        bank_name="Zenith Bank PLC",
        account_number_enc=b"x",
        account_number_hmac=str(uuid4()),
        account_last4="4857",
    )
    db_session.add(person)
    db_session.commit()
    return person


def new_wallet(api: TestClient, name: str = "Rent") -> dict:  # type: ignore[type-arg]
    response = api.post("/api/v1/wallets", json={"name": name, "category": "rent"})
    assert response.status_code == 201, response.text
    return response.json()


def new_rule(api: TestClient, destination_id: str, **extra: object) -> dict:  # type: ignore[type-arg]
    body = {
        "name": "Rent rule",
        "destination_type": "wallet",
        "destination_id": destination_id,
        "method": "fixed",
        "value": 100_000_00,
        "priority": 1,
        **extra,
    }
    response = api.post("/api/v1/split-rules", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def activate(api: TestClient, rule_id: str) -> dict:  # type: ignore[type-arg]
    response = api.post(f"/api/v1/split-rules/{rule_id}/activate", json={"confirm": True})
    assert response.status_code == 200, response.text
    return response.json()


def error(response) -> dict:  # type: ignore[no-untyped-def,type-arg]
    return response.json()["error"]
