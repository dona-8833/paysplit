"""The demo account (DEMO_ACCOUNT_ENABLED): the whole customer journey without outside services."""

from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.modules.salary_account.models import SalaryPayment
from app.modules.users.models import User

EMAIL, PASSWORD = "test@gmail.com", "test"


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("KYC_PROVIDER", "fake")
    monkeypatch.setenv("LIMITS", "{}")
    monkeypatch.setenv("DEMO_ACCOUNT_ENABLED", "true")


def login(client: TestClient):  # type: ignore[no-untyped-def]
    return client.post("/api/v1/auth/login", json={"email": EMAIL, "password": PASSWORD})


def test_the_demo_journey_from_sign_in_to_a_split(client: TestClient, db_session: Session) -> None:
    # First sign-in creates the account and asks for the email code, which is always 000000.
    first = login(client)
    assert first.status_code == 403 and first.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"
    assert client.post("/api/v1/auth/verify-email/resend", json={"email": EMAIL}).status_code == 202
    verified = client.post("/api/v1/auth/verify-email", json={"email": EMAIL, "code": "000000"})
    assert verified.status_code == 200, verified.text
    client.headers["Authorization"] = f"Bearer {verified.json()['access_token']}"
    assert client.get("/api/v1/auth/me").json()["is_demo"] is True

    # Profile, then an ID check that is approved at once and a salary account that opens at once.
    saved = client.put("/api/v1/me/profile", json={"country_code": "NG", "phone": "08034567890"})
    assert saved.status_code == 200, saved.text
    started = client.post(
        "/api/v1/kyc/sessions", json={"method": "passport"}, headers={"Idempotency-Key": "k1"}
    )
    assert started.status_code == 201, started.text
    assert started.json()["session_url"] == ""
    status = client.post(f"/api/v1/kyc/sessions/{started.json()['verification_id']}/sync")
    assert status.json()["overall_status"] == "approved"
    account = client.get("/api/v1/salary-account").json()
    assert (account["status"], account["is_test"]) == ("active", False), account

    # Without an active rule the salary just lands, and says why it wasn't split.
    unsplit = client.post("/api/v1/demo/pay-salary", json={"amount_minor": 10_000_00})
    assert unsplit.json()["split_execution_id"] is None
    assert unsplit.json()["split_skipped_reason"] == "NO_ACTIVE_RULES"

    # With a rule, every test salary splits on arrival: whatever the date, however many this month.
    wallet = client.post("/api/v1/wallets", json={"name": "Savings", "category": "savings"}).json()
    rule = client.post(
        "/api/v1/split-rules",
        json={
            "name": "Save",
            "destination_type": "wallet",
            "destination_id": wallet["id"],
            "method": "fixed",
            "value": 50_000_00,
            "priority": 1,
        },
    ).json()
    client.post(f"/api/v1/split-rules/{rule['id']}/activate", json={"confirm": True})
    for paid_count in (1, 2):
        paid = client.post("/api/v1/demo/pay-salary", json={"amount_minor": 200_000_00})
        assert paid.status_code == 201, paid.text
        assert paid.json()["split_execution_id"] is not None, paid.json()
        assert paid.json()["split_skipped_reason"] is None
        payment = db_session.get(SalaryPayment, UUID(paid.json()["payment_id"]))
        assert payment is not None and not payment.is_test
        assert payment.sender_name == "Demo Employer Ltd"
        balance = client.get(f"/api/v1/wallets/{wallet['id']}").json()["available_balance_minor"]
        assert balance == 50_000_00 * paid_count
    history = client.get("/api/v1/splits/executions").json()
    items = history["items"] if isinstance(history, dict) else history
    assert {item["trigger"] for item in items} == {"demo"}


def test_other_accounts_cannot_pay_themselves(client: TestClient, db_session: Session) -> None:
    login(client)  # creates the demo account; a different user is used below
    other = User(email="someone@example.com", password_hash="x", first_name="A", last_name="B")
    db_session.add(other)
    db_session.commit()
    from app.core.security import create_access_token

    token, _ = create_access_token(other.id, other.token_version)
    response = client.post(
        "/api/v1/demo/pay-salary",
        json={"amount_minor": 1_000_00},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 404
    assert db_session.scalar(select(SalaryPayment.id)) is None


def test_off_by_default_and_never_with_real_money(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("DEMO_ACCOUNT_ENABLED")
    assert login(client).json()["error"]["code"] == "INVALID_CREDENTIALS"
    assert db_session.scalar(select(User.id).where(User.email == EMAIL)) is None
    with pytest.raises(ValueError, match="PAYOUTS_MODE=provider"):
        Settings(demo_account_enabled=True, payouts_mode="provider")


def test_the_demo_password_works_on_an_existing_account(
    client: TestClient, db_session: Session
) -> None:
    from app.core.security import hash_password

    db_session.add(
        User(email=EMAIL, first_name="A", last_name="B", password_hash=hash_password("other-pass1"))
    )
    db_session.commit()
    # The account exists with another password: the demo password still signs in.
    reply = login(client)
    assert reply.status_code == 403 and reply.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"


def test_an_admin_can_start_the_demo_over(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ADMIN_BOOTSTRAP_EMAIL", "ops@example.com")
    monkeypatch.setenv("ADMIN_BOOTSTRAP_PASSWORD", "Bootstrap-pass-2026")
    monkeypatch.setenv("ADMIN_IP_ALLOWLIST", "")
    signed_in = client.post(
        "/api/v1/admin/auth/sign-in",
        json={"email": "ops@example.com", "password": "Bootstrap-pass-2026"},
    )
    assert signed_in.status_code == 200, signed_in.text
    admin = {"Authorization": f"Bearer {signed_in.json()['access_token']}"}
    assert client.get("/api/v1/admin/demo-account").status_code == 401

    before = client.get("/api/v1/admin/demo-account", headers=admin).json()
    assert before == {"enabled": True, "email": EMAIL, "account": None}

    # The demo signs in and verifies its email: the account exists and a session is live.
    login(client)
    client.post("/api/v1/auth/verify-email/resend", json={"email": EMAIL})
    verified = client.post("/api/v1/auth/verify-email", json={"email": EMAIL, "code": "000000"})
    token = verified.json()["access_token"]
    state = client.get("/api/v1/admin/demo-account", headers=admin).json()["account"]
    assert state["email_verified"] is True and state["kyc_status"] == "not_started"
    old_id = db_session.scalar(select(User.id).where(User.email == EMAIL))

    reset = client.post("/api/v1/admin/demo-account/reset", headers=admin)
    assert reset.status_code == 200, reset.text
    assert reset.json()["account"] is None
    # The old session ends, and the next sign-in starts a brand-new account at the email code.
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 401
    again = login(client)
    assert again.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"
    db_session.expire_all()
    retired = db_session.get(User, old_id)
    assert retired is not None and retired.status == "closed" and retired.email != EMAIL
    assert db_session.scalar(select(User.id).where(User.email == EMAIL)) not in (None, old_id)

    activity = client.get("/api/v1/admin/me/activity", headers=admin).json()
    assert any(item["label"] == "Reset the demo account" for item in activity["items"])
