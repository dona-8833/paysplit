"""Dedicated salary account (FR-07) and expected salary schedule (FR-08) over HTTP."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.integrations.payments.base import DedicatedAccount, ProviderError
from app.modules.kyc.models import KycVerification
from app.modules.salary_account import service
from app.modules.salary_account.models import SalaryAccount, SalaryPayment
from app.modules.users.models import User

URL = "/api/v1/salary-account"


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")


@pytest.fixture
def user(db_session: Session) -> User:
    row = User(
        email=f"{uuid4()}@example.com",
        password_hash="x",
        first_name="Ada",
        last_name="Obi",
        country_code="NG",
        phone_e164="+2348034567890",
        email_verified_at=datetime.now(UTC),
        kyc_status="approved",
    )
    db_session.add(row)
    db_session.flush()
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
    db_session.commit()
    return row


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def provider_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fail(*_: object, **__: object) -> DedicatedAccount:
        raise ProviderError("down")

    monkeypatch.setattr(service._fake, "create_dedicated_account", fail)


def test_account_opens_through_the_provider(api: TestClient) -> None:
    body = api.get(URL).json()
    assert body["status"] == "active"
    assert body["next_action"] is None
    assert body["bank_name"] == "PaySplit Bank"
    assert body["share_text"] == (
        f"Please pay my salary into: Account name {body['account_name']}, "
        f"Account number {body['account_number']}, Bank PaySplit Bank"
    )
    assert body["schedule"] == {
        "employer_name": None,
        "monthly_salary_minor": None,
        "expected_salary_day": None,
        "next_expected_salary_date": None,
        "next_expected_split_date": None,
        "cycle_status": None,
        "is_estimate": True,
        "impact_note": None,
    }
    assert api.post(URL, json={}).json()["error"]["code"] == "SALARY_ACCOUNT_EXISTS"


def test_failed_account_can_be_retried(api: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    provider_fails(monkeypatch)
    failed = api.get(URL).json()
    assert failed["status"] == "failed"
    assert failed["account_number"] is None
    assert failed["next_action"]["code"] == "RETRY"

    monkeypatch.undo()
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    retried = api.post(f"{URL}/retry", json={})
    assert retried.status_code == 200, retried.text
    assert retried.json()["status"] == "active"
    assert api.post(f"{URL}/retry", json={}).json()["error"]["code"] == (
        "SALARY_ACCOUNT_NOT_RETRYABLE"
    )


def test_too_many_failures_point_to_support(
    api: TestClient, monkeypatch: pytest.MonkeyPatch, db_session: Session
) -> None:
    provider_fails(monkeypatch)
    api.get(URL)
    account = db_session.query(SalaryAccount).one()
    account.attempts = service.MAX_ATTEMPTS
    db_session.commit()
    assert api.get(URL).json()["next_action"]["code"] == "CONTACT_SUPPORT"
    assert api.post(f"{URL}/retry").json()["error"]["code"] == "SALARY_ACCOUNT_RETRY_LIMIT"


def test_pending_account_is_checked_again_on_read(
    api: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def pending(*_: object, **__: object) -> DedicatedAccount:
        return DedicatedAccount("pending", "ref-1")

    monkeypatch.setattr(service._fake, "create_dedicated_account", pending)
    monkeypatch.setattr(service._fake, "get_dedicated_account", pending)
    body = api.get(URL).json()
    assert body["status"] == "pending"
    assert body["next_action"]["code"] == "WAIT"
    assert api.get(URL).json()["status"] == "pending"

    async def ready(*_: object, **__: object) -> DedicatedAccount:
        return DedicatedAccount("active", "ref-1", "9912345678", "Ada Obi", "PaySplit Bank", "000")

    monkeypatch.setattr(service._fake, "get_dedicated_account", ready)
    body = api.get(URL).json()
    assert body["status"] == "active"
    assert body["account_number"] == "9912345678"


def test_an_account_pending_too_long_fails_and_a_retry_gets_a_fresh_window(
    api: TestClient, db_session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def pending(*_: object, **__: object) -> DedicatedAccount:
        return DedicatedAccount("pending", "ref-1")

    monkeypatch.setattr(service._fake, "create_dedicated_account", pending)
    monkeypatch.setattr(service._fake, "get_dedicated_account", pending)
    assert api.get(URL).json()["status"] == "pending"

    account = db_session.query(SalaryAccount).filter_by(user_id=user.id).one()
    account.requested_at = datetime.now(UTC) - timedelta(hours=25)
    db_session.commit()
    body = api.get(URL).json()
    assert body["status"] == "failed"
    assert body["next_action"]["code"] == "RETRY"

    retried = api.post(f"{URL}/retry")
    assert retried.status_code == 200, retried.text
    # The retry restarts the clock: it isn't failed again on the next read.
    assert api.get(URL).json()["status"] == "pending"


def test_a_queued_account_never_times_out(api: TestClient, db_session: Session, user: User) -> None:
    db_session.add(
        SalaryAccount(
            user_id=user.id,
            provider="fake",
            status="pending",
            requested_at=datetime.now(UTC) - timedelta(days=30),
        )
    )
    db_session.commit()
    account = db_session.query(SalaryAccount).filter_by(user_id=user.id).one()
    assert service.is_queued(account)

    asyncio.run(service.refresh_pending(account))
    assert account.status == "pending"


def test_provider_fields_are_asked_for_and_checked(
    api: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fields = [
        {
            "key": "bvn",
            "label": "BVN",
            "type": "text",
            "required": True,
            "pattern": r"\d{11}",
            "sensitive": True,
        }
    ]
    monkeypatch.setattr(
        service._fake,
        "capabilities",
        lambda: {"supports_dedicated_accounts": True, "provisioning_fields": fields},
    )
    body = api.get(URL).json()
    assert body["status"] == "not_requested"
    assert body["required_fields"] == fields
    assert body["next_action"]["code"] == "REQUEST_ACCOUNT"

    bad = api.post(URL, json={"fields": {"bvn": "123"}}, headers={"Idempotency-Key": "a"})
    assert bad.status_code == 422
    assert "bvn" in bad.json()["error"]["fields"]

    good = api.post(URL, json={"fields": {"bvn": "12345678901"}}, headers={"Idempotency-Key": "b"})
    assert good.status_code == 201
    assert good.json()["status"] == "active"


def test_confirmed_salary_marks_the_cycle_received(
    api: TestClient, user: User, db_session: Session
) -> None:
    api.get(URL)
    today = service.today_for(user)
    assert (
        api.put("/api/v1/me/salary-schedule", json={"expected_salary_day": today.day}).json()[
            "cycle_status"
        ]
        == "upcoming"
    )

    account = db_session.query(SalaryAccount).one()
    db_session.add(
        SalaryPayment(
            user_id=user.id,
            salary_account_id=account.id,
            provider="fake",
            provider_reference=str(uuid4()),
            amount_minor=500_000_00,
            status="confirmed",
            confirmed_at=datetime.now(UTC),
        )
    )
    db_session.commit()

    schedule = api.get("/api/v1/me/salary-schedule").json()
    assert schedule["cycle_status"] == "received"
    assert schedule["next_expected_salary_date"] > today.isoformat()
    assert api.get(URL).json()["schedule"] == schedule


def test_salary_schedule_stores_employer_and_monthly_salary(api: TestClient) -> None:
    saved = api.put(
        "/api/v1/me/salary-schedule",
        json={
            "expected_salary_day": 25,
            "employer_name": "  Talent Nation ",
            "monthly_salary_minor": 850_000_00,
        },
    )
    assert saved.status_code == 200
    assert saved.json()["employer_name"] == "Talent Nation"
    assert saved.json()["monthly_salary_minor"] == 850_000_00

    # Changing only the day keeps the income details.
    api.put("/api/v1/me/salary-schedule", json={"expected_salary_day": 1})
    schedule = api.get("/api/v1/me/salary-schedule").json()
    assert schedule["expected_salary_day"] == 1
    assert schedule["employer_name"] == "Talent Nation"
    assert schedule["monthly_salary_minor"] == 850_000_00

    bad = api.put(
        "/api/v1/me/salary-schedule",
        json={"expected_salary_day": 1, "monthly_salary_minor": 0},
    )
    assert bad.status_code == 422
