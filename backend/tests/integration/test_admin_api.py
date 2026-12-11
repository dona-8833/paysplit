"""Admin console (FR-29 to FR-33): sign-in with two-step verification, sessions, roles, pay-ins."""

from collections.abc import Iterator
from datetime import timedelta
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from split_helpers import activate, error, make_user, new_rule, new_wallet
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.admin import totp
from app.modules.admin.models import Admin, PayinRun
from app.modules.auth.models import RefreshSession
from app.modules.salary_account.models import SalaryPayment
from app.modules.splits.models import SplitExecution

EMAIL = "ops@example.com"
PASSWORD = "Bootstrap-pass-2026"
AUTH = "/api/v1/admin/auth"


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("LIMITS", "{}")
    monkeypatch.setenv("ADMIN_BOOTSTRAP_EMAIL", EMAIL)
    monkeypatch.setenv("ADMIN_BOOTSTRAP_PASSWORD", PASSWORD)
    monkeypatch.setenv("ADMIN_IP_ALLOWLIST", "")
    yield


CLOCK = {"step": 1_000_000}


@pytest.fixture(autouse=True)
def totp_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """The authenticator clock, moved on by code() so every code is a fresh one."""
    CLOCK["step"] = 1_000_000
    monkeypatch.setattr(totp, "current_step", lambda at=None: CLOCK["step"])


def code(secret: str) -> str:
    CLOCK["step"] += 2
    return totp.code_at(secret, CLOCK["step"])


def sign_in_new(client: TestClient) -> tuple[dict, str]:  # type: ignore[type-arg]
    """Bootstrap admin: password, enrol, confirm. Returns (session body, authenticator secret)."""
    first = client.post(f"{AUTH}/sign-in", json={"email": EMAIL, "password": PASSWORD})
    assert first.status_code == 200, first.text
    assert first.json()["next"] == "mfa_enrol"
    mfa = first.json()["mfa_token"]
    start = client.post(f"{AUTH}/mfa/enrol/start", json={"mfa_token": mfa}).json()
    assert start["otpauth_uri"].startswith("otpauth://totp/")
    secret = start["secret_base32"]
    done = client.post(f"{AUTH}/mfa/enrol/confirm", json={"mfa_token": mfa, "code": code(secret)})
    assert done.status_code == 200, done.text
    return done.json(), secret


def bearer(body: dict) -> dict[str, str]:  # type: ignore[type-arg]
    return {"Authorization": f"Bearer {body['access_token']}"}


def test_bootstrap_admin_signs_in_with_two_steps(client: TestClient) -> None:
    body, secret = sign_in_new(client)
    assert len(body["recovery_codes"]) == 10
    assert body["admin"]["role"] == "admin" and "payins_create" in body["admin"]["permissions"]
    assert client.cookies.get("ps_admin_refresh")

    me = client.get("/api/v1/admin/me", headers=bearer(body))
    assert me.status_code == 200 and me.json()["mfa_enabled"] is True
    assert me.json()["session"]["idle_timeout_seconds"] == 30 * 60

    # Next sign-in: password, then a code (or a recovery code, once).
    again = client.post(f"{AUTH}/sign-in", json={"email": EMAIL, "password": PASSWORD}).json()
    assert again["next"] == "mfa_verify"
    wrong = client.post(
        f"{AUTH}/mfa/verify", json={"mfa_token": again["mfa_token"], "code": "000000"}
    )
    assert error(wrong)["code"] == "INVALID_CODE"
    recovery = body["recovery_codes"][0]
    ok = client.post(
        f"{AUTH}/mfa/verify", json={"mfa_token": again["mfa_token"], "recovery_code": recovery}
    )
    assert ok.status_code == 200, ok.text
    third = client.post(f"{AUTH}/sign-in", json={"email": EMAIL, "password": PASSWORD}).json()
    reused = client.post(
        f"{AUTH}/mfa/verify", json={"mfa_token": third["mfa_token"], "recovery_code": recovery}
    )
    assert error(reused)["code"] == "INVALID_CODE"
    assert (
        client.get("/api/v1/admin/me", headers=bearer(ok.json())).json()["recovery_codes_remaining"]
        == 9
    )


def test_wrong_passwords_lock_the_admin(client: TestClient) -> None:
    sign_in_new(client)
    for _ in range(4):
        bad = client.post(f"{AUTH}/sign-in", json={"email": EMAIL, "password": "nope-nope-nope"})
        assert error(bad)["code"] == "INVALID_CREDENTIALS"
    locked = client.post(f"{AUTH}/sign-in", json={"email": EMAIL, "password": "nope-nope-nope"})
    assert locked.status_code == 423 and error(locked)["details"]["retry_after_seconds"] > 0
    still = client.post(f"{AUTH}/sign-in", json={"email": EMAIL, "password": PASSWORD})
    assert still.status_code == 423


def test_unknown_email_is_just_invalid(client: TestClient) -> None:
    bad = client.post(f"{AUTH}/sign-in", json={"email": "nobody@example.com", "password": PASSWORD})
    assert error(bad)["code"] == "INVALID_CREDENTIALS"


def test_refresh_rotates_and_sign_out_ends_the_session(client: TestClient) -> None:
    body, _ = sign_in_new(client)
    refreshed = client.post(f"{AUTH}/refresh")
    assert refreshed.status_code == 200, refreshed.text
    token = refreshed.json()["access_token"]
    assert (
        client.get("/api/v1/admin/me", headers={"Authorization": f"Bearer {token}"}).status_code
        == 200
    )

    assert (
        client.post(f"{AUTH}/sign-out", headers={"Authorization": f"Bearer {token}"}).status_code
        == 204
    )
    gone = client.get("/api/v1/admin/me", headers={"Authorization": f"Bearer {token}"})
    assert gone.status_code == 401
    assert error(client.post(f"{AUTH}/refresh"))["code"] == "SESSION_EXPIRED"


def test_idle_session_expires(client: TestClient, db_session: Session) -> None:
    sign_in_new(client)
    for row in db_session.scalars(
        select(RefreshSession).where(RefreshSession.principal_type == "admin")
    ):
        row.created_at = row.created_at - timedelta(minutes=31)
    db_session.commit()
    assert error(client.post(f"{AUTH}/refresh"))["code"] == "SESSION_EXPIRED"


def test_recovery_codes_need_step_up(client: TestClient) -> None:
    body, secret = sign_in_new(client)
    denied = client.post("/api/v1/admin/me/recovery-codes", headers=bearer(body))
    assert denied.status_code == 403 and error(denied)["code"] == "ADMIN_STEP_UP_REQUIRED"
    grant = client.post(
        f"{AUTH}/step-up",
        json={"password": PASSWORD, "code": code(secret)},
        headers=bearer(body),
    )
    assert grant.status_code == 200, grant.text
    headers = {**bearer(body), "X-Admin-Step-Up-Token": grant.json()["step_up_token"]}
    fresh = client.post("/api/v1/admin/me/recovery-codes", headers=headers)
    assert fresh.status_code == 200 and len(fresh.json()["recovery_codes"]) == 10
    # Single use.
    assert client.post("/api/v1/admin/me/recovery-codes", headers=headers).status_code == 403


def test_support_role_reads_but_cannot_start_payins(
    client: TestClient, db_session: Session
) -> None:
    body, _ = sign_in_new(client)
    db_session.execute(update(Admin).values(role="support"))
    db_session.commit()
    assert client.get("/api/v1/admin/overview", headers=bearer(body)).status_code == 200
    user = make_user(db_session)
    refused = client.post(
        "/api/v1/admin/payins",
        json={"user_id": str(user.id), "amount_minor": 100_000_00},
        headers={**bearer(body), "Idempotency-Key": "k1"},
    )
    assert refused.status_code == 403 and error(refused)["code"] == "FORBIDDEN"


def test_customer_tokens_dont_open_the_console(client: TestClient, db_session: Session) -> None:
    user = make_user(db_session)
    token, _ = create_access_token(user.id, user.token_version)
    assert (
        client.get("/api/v1/admin/me", headers={"Authorization": f"Bearer {token}"}).status_code
        == 401
    )


def test_a_test_payin_is_booked_split_and_labelled(client: TestClient, db_session: Session) -> None:
    body, _ = sign_in_new(client)
    admin_headers = bearer(body)
    user = make_user(db_session)
    customer, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {customer}"
    wallet = new_wallet(client, "Rent")
    activate(client, new_rule(client, wallet["id"], value=100_000_00)["id"])
    del client.headers["Authorization"]

    review = client.get(f"/api/v1/admin/payins/review?user_id={user.id}", headers=admin_headers)
    assert review.status_code == 200 and review.json()["eligibility"]["eligible"] is True
    preview = client.get(
        f"/api/v1/admin/payins/preview?user_id={user.id}&amount_minor=50000000",
        headers=admin_headers,
    ).json()
    assert preview["expected_allocated_minor"] == 100_000_00 and preview["is_estimate"] is True

    started = client.post(
        "/api/v1/admin/payins",
        json={"user_id": str(user.id), "amount_minor": 500_000_00},
        headers={**admin_headers, "Idempotency-Key": "first"},
    )
    assert started.status_code == 201, started.text
    run = started.json()
    assert run["overall_status"] == "completed"
    assert run["split"]["trigger"] == "admin" and run["instructions"] is None
    replay = client.post(
        "/api/v1/admin/payins",
        json={"user_id": str(user.id), "amount_minor": 500_000_00},
        headers={**admin_headers, "Idempotency-Key": "first"},
    )
    assert replay.json()["id"] == run["id"]

    payment = db_session.scalar(select(SalaryPayment).where(SalaryPayment.user_id == user.id))
    assert payment is not None and payment.origin == "admin_test_payin" and payment.is_test

    client.headers["Authorization"] = f"Bearer {customer}"
    history = client.get("/api/v1/transactions").json()["items"]
    del client.headers["Authorization"]
    assert any(item["type_label"] == "Test salary pay-in" for item in history)

    # A second pay-in the same month isn't split automatically; Split now does it.
    second = client.post(
        "/api/v1/admin/payins",
        json={"user_id": str(user.id), "amount_minor": 200_000_00},
        headers={**admin_headers, "Idempotency-Key": "second"},
    ).json()
    assert second["overall_status"] == "confirmed_not_split"
    assert second["salary_payment"]["auto_split_skipped_reason"] == "CYCLE_ALREADY_SPLIT"
    assert second["actions"]["can_split_now"] is True
    split = client.post(
        f"/api/v1/admin/payins/{second['id']}/split",
        headers={**admin_headers, "Idempotency-Key": "split-1"},
    )
    assert split.status_code == 200, split.text
    assert split.json()["overall_status"] == "completed"
    assert db_session.scalar(
        select(SplitExecution).where(SplitExecution.trigger == "admin").limit(1)
    )

    listed = client.get("/api/v1/admin/payins?status=completed", headers=admin_headers).json()
    assert {item["id"] for item in listed["items"]} == {run["id"], second["id"]}
    payments = client.get("/api/v1/admin/salary-payments", headers=admin_headers).json()
    assert {item["origin"] for item in payments["items"]} == {"admin_test_payin"}
    detail = client.get(f"/api/v1/admin/users/{user.id}", headers=admin_headers)
    assert detail.status_code == 200 and detail.json()["counts"]["salary_payments"] == 2
    assert (
        client.get("/api/v1/admin/overview", headers=admin_headers).json()["salary"][
            "admin_test_payins_count"
        ]
        == 2
    )


def test_waiting_payin_can_be_cancelled(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.modules.admin import payins

    monkeypatch.setattr(payins, "method", lambda: "demo_bank")
    body, _ = sign_in_new(client)
    user = make_user(db_session)
    run = client.post(
        "/api/v1/admin/payins",
        json={"user_id": str(user.id), "amount_minor": 50_000_00},
        headers={**bearer(body), "Idempotency-Key": "wait"},
    ).json()
    assert run["overall_status"] == "awaiting_payment"
    assert run["instructions"]["narration"].startswith("PSPAY")
    busy = client.post(
        "/api/v1/admin/payins",
        json={"user_id": str(user.id), "amount_minor": 50_000_00},
        headers={**bearer(body), "Idempotency-Key": "again"},
    )
    assert error(busy)["code"] == "PAYIN_IN_PROGRESS"
    cancelled = client.post(f"/api/v1/admin/payins/{run['id']}/cancel", headers=bearer(body))
    assert cancelled.json()["overall_status"] == "cancelled"
    row = db_session.get(PayinRun, UUID(run["id"]))
    assert row is not None and row.closed_at is not None


def test_paystack_webhook_needs_a_signature(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("PAYMENTS_PROVIDER", "paystack")
    monkeypatch.setenv("PAYSTACK_SECRET_KEY", "sk_test_x")
    refused = client.post("/api/v1/webhooks/paystack", content=b"{}")
    assert refused.status_code == 401


def test_invited_admin_sets_password_then_enrols(
    client: TestClient,
    db_session: Session,
    fake_email_client: object,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.admin import auth_service

    monkeypatch.setattr(auth_service, "get_email_client", lambda: fake_email_client)
    _, link = auth_service.invite(db_session, "new.admin@example.com", "New", "Person", "support")
    db_session.commit()
    token = link.split("#token=")[1]
    mismatch = client.post(
        f"{AUTH}/invite/accept",
        json={"token": token, "new_password": "short", "confirm_password": "other"},
    )
    assert error(mismatch)["code"] == "PASSWORD_MISMATCH"
    ok = client.post(
        f"{AUTH}/invite/accept",
        json={
            "token": token,
            "new_password": "A-long-pass-2026",
            "confirm_password": "A-long-pass-2026",
        },
    )
    assert ok.status_code == 200 and ok.json()["next"] == "mfa_enrol"
    again = client.post(
        f"{AUTH}/invite/accept",
        json={
            "token": token,
            "new_password": "A-long-pass-2026",
            "confirm_password": "A-long-pass-2026",
        },
    )
    assert error(again)["code"] == "INVITE_LINK_INVALID"
    admin = db_session.scalar(select(Admin).where(Admin.email == "new.admin@example.com"))
    db_session.refresh(admin)
    assert admin is not None and admin.status == "active" and admin.password_hash


def test_env_login_is_checked_on_every_sign_in(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    sign_in_new(client)
    monkeypatch.setenv("ADMIN_BOOTSTRAP_PASSWORD", "abc")
    old = client.post(f"{AUTH}/sign-in", json={"email": EMAIL, "password": PASSWORD})
    assert error(old)["code"] == "INVALID_CREDENTIALS"
    new = client.post(f"{AUTH}/sign-in", json={"email": EMAIL, "password": "abc"})
    assert new.status_code == 200 and new.json()["next"] == "mfa_verify"
