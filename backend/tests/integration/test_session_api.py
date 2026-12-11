"""Contract tests for login, refresh-token rotation and logout."""

from datetime import timedelta

import pytest
from conftest import ManualClock
from fakes.email import FakeEmailClient
from fastapi.testclient import TestClient
from httpx2 import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.audit.models import AuditLog
from app.modules.auth.models import RefreshSession
from app.modules.users.models import User

AUTH = "/api/v1/auth"
EMAIL = "ada@example.com"
PASSWORD = "analytical1"
FRONTEND = {"Origin": "http://localhost:5173"}


def signed_up(client: TestClient, fake_email_client: FakeEmailClient, verify: bool = True) -> None:
    response = client.post(
        f"{AUTH}/register",
        json={
            "first_name": "Ada",
            "last_name": "Lovelace",
            "email": EMAIL,
            "password": PASSWORD,
            "confirm_password": PASSWORD,
        },
    )
    assert response.status_code == 202
    if verify:
        code = fake_email_client.code_for(EMAIL)
        assert (
            client.post(f"{AUTH}/verify-email", json={"email": EMAIL, "code": code}).status_code
            == 200
        )
    client.cookies.clear()  # start each test signed out


def login(client: TestClient, email: str = EMAIL, password: str = PASSWORD) -> Response:
    return client.post(
        f"{AUTH}/login", json={"email": email, "password": password}, headers=FRONTEND
    )


def refresh(client: TestClient, token: str | None = None) -> Response:
    if token is not None:
        client.cookies.clear()
        client.cookies.set("ps_refresh", token, path="/api/v1/auth")
    return client.post(f"{AUTH}/refresh", headers=FRONTEND)


def error_code(response: Response) -> str:
    return response.json()["error"]["code"]


def actions(db_session: Session) -> list[str]:
    db_session.expire_all()
    return [log.action for log in db_session.scalars(select(AuditLog).order_by(AuditLog.id))]


def test_login_returns_access_token_user_and_refresh_cookie(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    signed_up(client, fake_email_client)

    response = login(client, email="  ADA@example.com ")

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] > 0
    assert body["user"]["email"] == EMAIL
    assert body["user"]["onboarding"]["is_complete"] is False
    cookie = response.headers["set-cookie"].lower()
    assert "ps_refresh=" in cookie
    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    assert "path=/api/v1/auth" in cookie
    me = client.get(f"{AUTH}/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert "auth.login_succeeded" in actions(db_session)
    stored = db_session.scalars(select(RefreshSession)).all()
    assert all(client.cookies["ps_refresh"] not in session.token_hash for session in stored)


def test_wrong_password_and_unknown_email_get_the_same_answer(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    signed_up(client, fake_email_client)

    wrong = login(client, password="not-the-password1")
    unknown = login(client, email="nobody@example.com")

    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert error_code(wrong) == "INVALID_CREDENTIALS"
    assert "set-cookie" not in wrong.headers
    assert actions(db_session).count("auth.login_failed") == 2


def test_unverified_accounts_are_told_to_verify_only_with_the_right_password(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    signed_up(client, fake_email_client, verify=False)

    assert error_code(login(client, password="not-the-password1")) == "INVALID_CREDENTIALS"
    response = login(client)
    assert response.status_code == 403
    assert error_code(response) == "EMAIL_NOT_VERIFIED"


def test_inactive_accounts_cannot_sign_in(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    signed_up(client, fake_email_client)
    user = db_session.scalar(select(User).where(User.email == EMAIL))
    assert user is not None
    user.status = "suspended"
    db_session.commit()

    response = login(client)
    assert response.status_code == 403
    assert error_code(response) == "ACCOUNT_DISABLED"


def test_login_attempts_are_rate_limited_per_email(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    signed_up(client, fake_email_client)
    for _ in range(10):
        assert login(client, password="not-the-password1").status_code == 401

    limited = login(client)
    assert limited.status_code == 429
    assert error_code(limited) == "RATE_LIMITED"
    assert int(limited.headers["Retry-After"]) > 0


def test_refresh_rotates_the_token_and_keeps_the_user_signed_in(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    signed_up(client, fake_email_client)
    login(client)
    first = client.cookies["ps_refresh"]

    response = refresh(client)

    assert response.status_code == 200
    second = client.cookies["ps_refresh"]
    assert second != first
    token = response.json()["access_token"]
    assert client.get(f"{AUTH}/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200
    assert refresh(client).status_code == 200


def test_reusing_a_rotated_token_ends_the_whole_session(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    signed_up(client, fake_email_client)
    login(client)
    stolen = client.cookies["ps_refresh"]
    assert refresh(client).status_code == 200
    current = client.cookies["ps_refresh"]

    replay = refresh(client, stolen)

    assert replay.status_code == 401
    assert error_code(replay) == "INVALID_REFRESH_TOKEN"
    assert "max-age=0" in replay.headers["set-cookie"].lower()
    assert "auth.refresh_reuse_detected" in actions(db_session)
    # The legitimate holder's newer token was revoked with the family.
    assert refresh(client, current).status_code == 401


def test_refresh_without_a_valid_cookie_is_refused(client: TestClient) -> None:
    missing = client.post(f"{AUTH}/refresh", headers=FRONTEND)
    assert missing.status_code == 401
    assert error_code(missing) == "INVALID_REFRESH_TOKEN"
    assert refresh(client, "made-up-token").status_code == 401


def test_refresh_tokens_expire(
    client: TestClient, fake_email_client: FakeEmailClient, clock: ManualClock
) -> None:
    signed_up(client, fake_email_client)
    login(client)
    clock.advance(timedelta(days=30, seconds=1))

    assert error_code(refresh(client)) == "INVALID_REFRESH_TOKEN"


def test_refresh_is_refused_once_the_account_is_suspended(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    signed_up(client, fake_email_client)
    login(client)
    user = db_session.scalar(select(User).where(User.email == EMAIL))
    assert user is not None
    user.status = "suspended"
    db_session.commit()

    assert refresh(client).status_code == 401


def test_cookie_routes_refuse_other_origins(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    signed_up(client, fake_email_client)
    login(client)

    for path in ("/refresh", "/logout"):
        response = client.post(f"{AUTH}{path}", headers={"Origin": "https://evil.example"})
        assert response.status_code == 403
        assert error_code(response) == "ORIGIN_NOT_ALLOWED"
    assert refresh(client).status_code == 200


def test_logout_ends_the_session_and_clears_the_cookie(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    signed_up(client, fake_email_client)
    login(client)
    token = client.cookies["ps_refresh"]

    response = client.post(f"{AUTH}/logout", headers=FRONTEND)

    assert response.status_code == 204
    assert "ps_refresh=" in response.headers["set-cookie"]
    assert "ps_refresh" not in client.cookies
    assert refresh(client, token).status_code == 401
    assert "auth.logged_out" in actions(db_session)


def test_logout_is_idempotent(client: TestClient) -> None:
    assert client.post(f"{AUTH}/logout", headers=FRONTEND).status_code == 204
    assert client.post(f"{AUTH}/logout", headers=FRONTEND).status_code == 204


def test_login_trims_the_password_like_registration_does(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    signed_up(client, fake_email_client)
    assert login(client, password=f"  {PASSWORD} ").status_code == 200


def test_cross_site_mode_sets_a_partitioned_samesite_none_cookie(
    client: TestClient, fake_email_client: FakeEmailClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    signed_up(client, fake_email_client)
    monkeypatch.setenv("COOKIE_SAMESITE", "none")
    monkeypatch.setenv("COOKIE_SECURE", "true")

    response = login(client)

    cookie = response.headers["set-cookie"].lower()
    assert "samesite=none" in cookie
    assert "secure" in cookie
    assert "partitioned" in cookie
    assert "httponly" in cookie


def test_cross_site_mode_requires_an_origin_on_cookie_routes(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("COOKIE_SAMESITE", "none")
    monkeypatch.setenv("COOKIE_SECURE", "true")

    for path in ("/refresh", "/logout"):
        response = client.post(f"{AUTH}{path}")
        assert response.status_code == 403
        assert error_code(response) == "ORIGIN_NOT_ALLOWED"
    assert client.post(f"{AUTH}/logout", headers=FRONTEND).status_code == 204


def test_samesite_none_without_secure_is_refused_at_startup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from pydantic import ValidationError

    from app.core.config import Settings

    monkeypatch.setenv("DATABASE_URL", "sqlite://")
    monkeypatch.setenv("COOKIE_SAMESITE", "none")
    monkeypatch.setenv("COOKIE_SECURE", "false")
    with pytest.raises(ValidationError, match="COOKIE_SECURE"):
        Settings(_env_file=None)
