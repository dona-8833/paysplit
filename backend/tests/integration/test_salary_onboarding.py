"""The salary account opens by itself after ID approval and drives onboarding."""

import asyncio
import re
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fakes.email import FakeEmailClient
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.integrations.kyc.base import NormalizedDecision
from app.integrations.payments.base import DedicatedAccount, ProviderError
from app.modules.kyc import service as kyc_service
from app.modules.kyc.models import KycVerification
from app.modules.salary_account import service
from app.modules.salary_account.models import SalaryAccount
from app.modules.users.models import User


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("KYC_PROVIDER", "fake")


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
    )
    db_session.add(row)
    db_session.commit()
    return row


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def steps(api: TestClient) -> dict[str, dict[str, object]]:
    body = api.get("/api/v1/me/onboarding").json()
    return {step["key"]: step for step in body["steps"]}


def approve(db_session: Session, user: User) -> None:
    """ID verification approved, as the webhook or status sync would record it."""
    row = KycVerification(
        user_id=user.id,
        provider="fake",
        country_code="NG",
        workflow_id="test-workflow",
        method="document",
        overall_status="in_progress",
    )
    db_session.add(row)
    db_session.flush()
    decision = NormalizedDecision(
        "Approved", "passed", "passed", "unknown", None, None, datetime.now(UTC)
    )
    kyc_service.apply_decision(db_session, row, decision, "webhook")
    db_session.commit()


def account(db_session: Session) -> SalaryAccount:
    db_session.expire_all()
    row = db_session.scalar(select(SalaryAccount))
    assert row is not None
    return row


def test_steps_are_ordered_and_locked_before_approval(api: TestClient) -> None:
    onboarding = steps(api)
    assert list(onboarding) == [
        "email_verification",
        "profile",
        "identity",
        "liveness",
        "salary_account",
        "salary_date",
        "first_rule",
    ]
    assert onboarding["salary_account"]["title"] == "Add salary source"
    assert onboarding["salary_account"]["status"] == "locked"
    assert onboarding["first_rule"]["title"] == "Set your first rule"
    assert onboarding["first_rule"]["status"] == "locked"


def test_approval_creates_the_account_then_unlocks_the_first_rule(
    api: TestClient, db_session: Session, user: User
) -> None:
    approve(db_session, user)
    assert account(db_session).status == "pending"
    onboarding = steps(api)
    assert onboarding["salary_account"]["status"] == "in_progress"
    assert onboarding["salary_account"]["blocking_reason"] == "SALARY_ACCOUNT_PENDING"
    assert onboarding["first_rule"]["status"] == "locked"

    asyncio.run(service.start_queued(db_session, db_session.get(User, user.id)))  # type: ignore[arg-type]
    assert account(db_session).status == "active"

    onboarding = steps(api)
    assert onboarding["salary_account"]["status"] == "complete"
    assert onboarding["first_rule"]["status"] == "action_required"
    body = api.get("/api/v1/salary-account").json()
    assert body["status"] == "active"
    assert body["is_test"] is True


def test_status_sync_opens_the_account_right_after_approval(api: TestClient) -> None:
    started = api.post("/api/v1/kyc/sessions", json={"method": "bvn"})
    assert started.status_code == 201, started.text
    verification_id = started.json()["verification_id"]
    session_id = api.get("/api/v1/kyc/status").json().get("provider_session_id")
    rows = list(kyc_service._fake.sessions)
    kyc_service._fake.set_status(session_id or rows[-1], "Approved")

    synced = api.post(f"/api/v1/kyc/sessions/{verification_id}/sync")
    assert synced.json()["overall_status"] == "approved"
    assert steps(api)["salary_account"]["status"] == "complete"


def test_a_queued_account_is_opened_on_read(
    api: TestClient, db_session: Session, user: User
) -> None:
    approve(db_session, user)  # The provider call never happened (e.g. it was down).
    assert api.get("/api/v1/salary-account").json()["status"] == "active"


def test_profile_problems_ask_the_user_to_complete_their_profile(
    api: TestClient, db_session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def rejects_phone(*_: object, **__: object) -> DedicatedAccount:
        raise ProviderError("Invalid phone number for customer")

    monkeypatch.setattr(service._fake, "create_dedicated_account", rejects_phone)
    approve(db_session, user)
    body = api.get("/api/v1/salary-account").json()
    assert body["status"] == "failed"
    assert body["next_action"]["code"] == "COMPLETE_PROFILE"
    assert steps(api)["salary_account"]["status"] == "failed"

    # Fixing the profile queues the account again; the next read opens it.
    monkeypatch.undo()
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("KYC_PROVIDER", "fake")
    saved = api.put("/api/v1/me/profile", json={"country_code": "NG", "phone": "08034567891"})
    assert saved.status_code == 200, saved.text
    assert steps(api)["salary_account"]["status"] == "in_progress"
    assert api.get("/api/v1/salary-account").json()["status"] == "active"


def test_missing_phone_is_caught_before_calling_the_provider(
    db_session: Session, user: User
) -> None:
    user.phone_e164 = None
    row = SalaryAccount(user_id=user.id, provider="fake", status="pending")
    db_session.add(row)
    db_session.flush()
    asyncio.run(service.provision(row, user, {}))
    assert row.status == "failed"
    assert row.provider_customer_ref is None
    assert service.next_action(row, []) == {
        "code": "COMPLETE_PROFILE",
        "message": "Add your phone number to finish creating your salary account.",
    }


def test_without_a_gateway_paysplit_issues_the_account_and_keeps_its_balance(
    api: TestClient, db_session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.modules.ledger.models import LedgerAccount

    monkeypatch.setenv("PAYMENTS_PROVIDER", "internal")
    approve(db_session, user)
    asyncio.run(service.start_queued(db_session, db_session.get(User, user.id)))  # type: ignore[arg-type]

    body = api.get("/api/v1/salary-account").json()
    assert body["status"] == "active"
    assert body["bank_name"] == "PaySplit"
    assert body["account_name"] == "Ada Obi"
    assert len(body["account_number"]) == 10 and body["account_number"].isdigit()
    assert body["is_test"] is False
    assert body["balance_minor"] == 0

    row = account(db_session)
    ledger = db_session.get(LedgerAccount, row.ledger_account_id)
    assert ledger is not None and ledger.code == f"salary:{row.id}"
    ledger.balance_minor = 150_000_00
    db_session.commit()
    assert api.get("/api/v1/salary-account").json()["balance_minor"] == 150_000_00
    assert steps(api)["salary_account"]["status"] == "complete"


def test_internal_account_numbers_are_unique(db_session: Session) -> None:
    numbers = {service._new_account_number(db_session) for _ in range(50)}
    assert len(numbers) == 50
    assert all(len(number) == 10 and number.startswith("90") for number in numbers)


def test_an_approved_verification_completes_every_kyc_step(
    api: TestClient, db_session: Session, user: User
) -> None:
    approve(db_session, user)
    row = db_session.scalar(select(KycVerification).where(KycVerification.user_id == user.id))
    # An approved verification stores Didit's raw liveness result, "passed"; the step must still
    # read "complete" so the "Complete KYC" stage shows as done.
    assert row is not None and row.liveness_status == "passed"

    onboarding = steps(api)

    assert [onboarding[key]["status"] for key in ("profile", "identity", "liveness")] == [
        "complete",
        "complete",
        "complete",
    ]


def test_approval_and_the_open_account_are_each_emailed_once(
    api: TestClient, user: User, fake_email_client: FakeEmailClient
) -> None:
    started = api.post("/api/v1/kyc/sessions", json={"method": "bvn"})
    assert started.status_code == 201, started.text
    verification_id = started.json()["verification_id"]
    session_id = api.get("/api/v1/kyc/status").json().get("provider_session_id")
    kyc_service._fake.set_status(session_id or list(kyc_service._fake.sessions)[-1], "Approved")

    api.post(f"/api/v1/kyc/sessions/{verification_id}/sync")
    api.post(f"/api/v1/kyc/sessions/{verification_id}/sync")  # a second sync sends nothing new

    sent = fake_email_client.for_address(user.email)
    subjects = [message.subject for message in sent]
    assert subjects.count("Your verification result") == 1
    assert subjects.count("Your salary account is ready") == 1
    ready = next(m for m in sent if m.subject == "Your salary account is ready")
    # The account number stays in the app, never in the email.
    assert not re.search(r"\d{10}", ready.text)
