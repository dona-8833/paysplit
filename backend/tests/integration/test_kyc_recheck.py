"""'Check again': the user (while in review) and admins re-ask the provider for its decision."""

import asyncio
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from split_helpers import make_user
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.audit.models import AuditLog
from app.modules.kyc import service
from app.modules.salary_account.models import SalaryAccount
from app.modules.users.models import User

ADMIN_EMAIL = "ops@example.com"
ADMIN_PASSWORD = "Bootstrap-pass-2026"


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("KYC_PROVIDER", "fake")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("LIMITS", "{}")
    monkeypatch.setenv("KYC_MAX_SESSIONS_PER_DAY", "10")
    monkeypatch.setenv("ADMIN_BOOTSTRAP_EMAIL", ADMIN_EMAIL)
    monkeypatch.setenv("ADMIN_BOOTSTRAP_PASSWORD", ADMIN_PASSWORD)
    monkeypatch.setenv("ADMIN_IP_ALLOWLIST", "")
    yield


def in_review(db_session: Session) -> User:
    """A user whose verification the provider still has in review."""
    user = make_user(db_session, approved=False)
    db_session.commit()
    row = asyncio.run(service.create(db_session, user, "bvn"))
    service._fake.set_status(row.provider_session_id or "", "In Review", "passed", "passed")
    asyncio.run(service.sync(db_session, row))
    db_session.commit()
    assert row.overall_status == "pending_review"
    return user


def headers(user: User) -> dict[str, str]:
    token, _ = create_access_token(user.id, user.token_version)
    return {"Authorization": f"Bearer {token}"}


def provider_approves(db_session: Session, user: User) -> None:
    row = service.latest(db_session, user)
    assert row is not None
    service._fake.set_status(row.provider_session_id or "", "Approved", "passed", "passed")


def salary_account(db_session: Session, user: User) -> SalaryAccount | None:
    db_session.expire_all()
    return db_session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))


def test_checking_again_picks_up_an_approval_and_opens_the_salary_account(
    client: TestClient, db_session: Session
) -> None:
    user = in_review(db_session)

    still = client.post("/api/v1/kyc/status/refresh", headers=headers(user))
    assert still.status_code == 200, still.text
    assert still.json()["overall_status"] == "pending_review"

    provider_approves(db_session, user)
    done = client.post("/api/v1/kyc/status/refresh", headers=headers(user))
    assert done.json()["overall_status"] == "approved"
    assert salary_account(db_session, user) is not None


def admin_headers(client: TestClient) -> dict[str, str]:
    response = client.post(
        "/api/v1/admin/auth/sign-in", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_admin_recheck_approves_and_queues_the_salary_account(
    client: TestClient, db_session: Session
) -> None:
    user = in_review(db_session)
    provider_approves(db_session, user)

    response = client.post(
        f"/api/v1/admin/users/{user.id}/kyc/recheck", headers=admin_headers(client)
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["kyc_status"] == "approved"
    assert body["changed"] is True
    assert body["salary_account_status"] is not None
    assert db_session.scalar(select(AuditLog).where(AuditLog.action == "admin.user_kyc_rechecked"))


def test_admin_recheck_opens_a_missing_salary_account_for_an_approved_user(
    client: TestClient, db_session: Session
) -> None:
    user = make_user(db_session)
    # Approved before the account could be queued (as with the held duplicate in Neon).
    db_session.execute(delete(SalaryAccount).where(SalaryAccount.user_id == user.id))
    db_session.commit()
    assert salary_account(db_session, user) is None

    response = client.post(
        f"/api/v1/admin/users/{user.id}/kyc/recheck", headers=admin_headers(client)
    )
    assert response.status_code == 200, response.text
    assert response.json()["changed"] is False
    assert salary_account(db_session, user) is not None
