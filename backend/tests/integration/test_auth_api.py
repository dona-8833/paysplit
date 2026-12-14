"""Contract tests for FR-01 registration and email verification."""

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from typing import Any

import pytest
from conftest import ManualClock
from fakes.email import FakeEmailClient
from fastapi.testclient import TestClient
from httpx2 import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, verify_password
from app.modules.audit.models import AuditLog
from app.modules.auth.models import AuthToken
from app.modules.notifications.models import Notification
from app.modules.users.models import User

AUTH = "/api/v1/auth"
REGISTER_DETAILS = {
    "first_name": "Ada",
    "last_name": "Lovelace",
    "email": "ada@example.com",
    "password": "analytical1",
    "confirm_password": "analytical1",
}


def register(client: TestClient, email: str = "ada@example.com", **overrides: str) -> Response:
    return client.post(f"{AUTH}/register", json={**REGISTER_DETAILS, "email": email, **overrides})


def verify(client: TestClient, email: str, code: str) -> Response:
    return client.post(f"{AUTH}/verify-email", json={"email": email, "code": code})


def user_by_email(session: Session, email: str) -> User:
    user = session.scalar(select(User).where(User.email == email))
    assert user is not None
    return user


def assert_error(response: Response, status: int, code: str) -> dict[str, Any]:
    assert response.status_code == status
    body = response.json()
    assert set(body) == {"error"}
    assert body["error"]["code"] == code
    assert "message" in body["error"]
    assert "fields" in body["error"]
    return body["error"]


def test_register_creates_unverified_user_and_sends_only_a_hashed_code(
    client: TestClient, db_session: Session, fake_email_client: FakeEmailClient
) -> None:
    response = register(client)
    code = fake_email_client.code_for("ada@example.com")

    assert response.status_code == 202
    assert response.json() == {"email": "ada@example.com", "verification": "sent"}
    user = user_by_email(db_session, "ada@example.com")
    assert user.email_verified_at is None
    assert verify_password("analytical1", user.password_hash)
    messages = fake_email_client.for_address("ada@example.com")
    assert len(messages) == 1
    assert re.search(r"\b\d{6}\b", messages[0].text)
    assert all(code not in token.token_hash for token in db_session.scalars(select(AuthToken)))
    notification = db_session.scalar(select(Notification))
    assert notification is not None
    assert notification.template == "verify_email"


@pytest.mark.parametrize(
    ("missing_field",),
    [(field,) for field in REGISTER_DETAILS],
)
def test_register_requires_every_field(client: TestClient, missing_field: str) -> None:
    payload = {**REGISTER_DETAILS}
    del payload[missing_field]

    error = assert_error(client.post(f"{AUTH}/register", json=payload), 422, "VALIDATION_ERROR")

    assert missing_field in error["fields"]


def test_register_rejects_invalid_email(client: TestClient) -> None:
    error = assert_error(register(client, email="not-an-email"), 422, "VALIDATION_ERROR")
    assert "email" in error["fields"]


def test_register_puts_password_mismatch_on_confirmation_field(client: TestClient) -> None:
    error = assert_error(register(client, confirm_password="another1"), 422, "VALIDATION_ERROR")
    assert "confirm_password" in error["fields"]


@pytest.mark.parametrize(
    ("password", "field"),
    [
        ("abc123x", "password"),
        ("a1" + "x" * 127, "password"),
        ("abcdefghij", "password"),
        ("1234567890", "password"),
    ],
)
def test_register_reports_each_password_rule(client: TestClient, password: str, field: str) -> None:
    error = assert_error(
        register(client, password=password, confirm_password=password),
        422,
        "VALIDATION_ERROR",
    )
    assert field in error["fields"]


def test_register_rejects_password_equal_to_email(client: TestClient) -> None:
    email = "ada1@example.com"
    error = assert_error(
        register(client, email=email, password=email, confirm_password=email),
        422,
        "VALIDATION_ERROR",
    )
    assert "password" in error["fields"]


def test_register_normalizes_email_and_matches_duplicates_case_insensitively(
    client: TestClient, db_session: Session, fake_email_client: FakeEmailClient
) -> None:
    first = client.post(
        f"{AUTH}/register",
        json={**REGISTER_DETAILS, "email": "  User@Example.COM "},
    )
    second = register(client, email="USER@example.com", first_name="Grace")

    assert first.status_code == second.status_code == 202
    assert first.json()["email"] == second.json()["email"] == "user@example.com"
    user = user_by_email(db_session, "user@example.com")
    assert user.first_name == "Grace"
    assert len(fake_email_client.for_address("user@example.com")) == 2


def test_duplicate_unverified_replaces_details_invalidates_old_code_and_verifies(
    client: TestClient, db_session: Session, fake_email_client: FakeEmailClient
) -> None:
    assert register(client).status_code == 202
    first_code = fake_email_client.code_for("ada@example.com")
    assert (
        register(
            client,
            first_name="Grace",
            last_name="Hopper",
            password="compiler21",
            confirm_password="compiler21",
        ).status_code
        == 202
    )
    second_code = fake_email_client.code_for("ada@example.com")

    user = user_by_email(db_session, "ada@example.com")
    assert (user.first_name, user.last_name) == ("Grace", "Hopper")
    assert verify_password("compiler21", user.password_hash)
    assert_error(verify(client, "ada@example.com", first_code), 400, "INVALID_OR_EXPIRED_CODE")
    assert verify(client, "ada@example.com", second_code).status_code == 200


def test_duplicate_verified_does_not_change_account_and_sends_account_exists_email(
    client: TestClient, db_session: Session, fake_email_client: FakeEmailClient
) -> None:
    assert register(client).status_code == 202
    code = fake_email_client.code_for("ada@example.com")
    assert verify(client, "ada@example.com", code).status_code == 200
    original_hash = user_by_email(db_session, "ada@example.com").password_hash
    before_duplicate = len(fake_email_client.for_address("ada@example.com"))

    response = register(
        client,
        first_name="Changed",
        last_name="Name",
        password="different2",
        confirm_password="different2",
    )

    assert response.status_code == 202
    assert response.json() == {"email": "ada@example.com", "verification": "sent"}
    user = user_by_email(db_session, "ada@example.com")
    assert (user.first_name, user.last_name) == ("Ada", "Lovelace")
    assert user.password_hash == original_hash
    assert verify_password("analytical1", user.password_hash)
    messages = fake_email_client.for_address("ada@example.com")
    assert len(messages) == before_duplicate + 1
    assert "already have a PaySplit account" in messages[-1].text
    assert "verification code" not in messages[-1].text.lower()


def test_concurrent_duplicate_registration_creates_one_user(
    client: TestClient, db_session: Session
) -> None:
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: register(client), range(2)))

    assert [response.status_code for response in responses] == [202, 202]
    assert all(
        response.json() == {"email": "ada@example.com", "verification": "sent"}
        for response in responses
    )
    assert db_session.scalar(select(User).where(User.email == "ada@example.com")) is not None
    assert len(list(db_session.scalars(select(User)))) == 1


def test_verify_returns_cookie_and_token_works_on_me_then_code_cannot_be_reused(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    assert register(client).status_code == 202
    code = fake_email_client.code_for("ada@example.com")

    response = verify(client, "ada@example.com", code)

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] > 0
    assert body["user"]["email_verified"] is True
    assert set(body["user"]) == {
        "id",
        "first_name",
        "last_name",
        "email",
        "email_verified",
        "kyc_status",
        "created_at",
        "onboarding",
        "is_demo",
    }
    cookie = response.headers["set-cookie"].lower()
    assert "ps_refresh=" in cookie
    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    me = client.get(f"{AUTH}/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json()["email_verified"] is True
    assert user_by_email(db_session, "ada@example.com").email_verified_at is not None
    assert_error(verify(client, "ada@example.com", code), 400, "INVALID_OR_EXPIRED_CODE")


def test_verify_wrong_expired_invalidated_unknown_and_already_verified_share_error(
    client: TestClient, fake_email_client: FakeEmailClient, clock: ManualClock
) -> None:
    assert register(client).status_code == 202
    wrong = verify(client, "ada@example.com", "999999")
    assert register(client, email="expired@example.com").status_code == 202
    clock.advance(timedelta(minutes=15, seconds=1))
    expired = verify(
        client, "expired@example.com", fake_email_client.code_for("expired@example.com")
    )
    assert register(client, email="resend@example.com").status_code == 202
    old_code = fake_email_client.code_for("resend@example.com")
    assert (
        client.post(f"{AUTH}/verify-email/resend", json={"email": "resend@example.com"}).status_code
        == 202
    )
    invalidated = verify(client, "resend@example.com", old_code)
    unknown = verify(client, "unknown@example.com", "123456")
    assert register(client, email="verified@example.com").status_code == 202
    verified_code = fake_email_client.code_for("verified@example.com")
    assert verify(client, "verified@example.com", verified_code).status_code == 200
    already_verified = verify(client, "verified@example.com", verified_code)

    errors = [
        assert_error(response, 400, "INVALID_OR_EXPIRED_CODE")
        for response in (wrong, expired, invalidated, unknown, already_verified)
    ]
    assert {error["message"] for error in errors} == {
        "The verification code is invalid or expired."
    }


def test_five_wrong_codes_lock_out_correct_code(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    assert register(client).status_code == 202
    code = fake_email_client.code_for("ada@example.com")

    for _ in range(5):
        assert_error(verify(client, "ada@example.com", "999999"), 400, "INVALID_OR_EXPIRED_CODE")

    assert_error(verify(client, "ada@example.com", code), 400, "INVALID_OR_EXPIRED_CODE")


def test_resend_is_generic_replaces_code_and_enforces_cooldown(
    client: TestClient, fake_email_client: FakeEmailClient, clock: ManualClock
) -> None:
    unknown = client.post(f"{AUTH}/verify-email/resend", json={"email": "unknown@example.com"})
    assert unknown.status_code == 202
    assert unknown.json() == {"verification": "sent"}
    assert fake_email_client.sent == []

    assert register(client, email="verified@example.com").status_code == 202
    verified_code = fake_email_client.code_for("verified@example.com")
    assert verify(client, "verified@example.com", verified_code).status_code == 200
    sent_after_verify = len(fake_email_client.sent)
    verified_resend = client.post(
        f"{AUTH}/verify-email/resend", json={"email": "verified@example.com"}
    )
    assert verified_resend.status_code == 202
    assert len(fake_email_client.sent) == sent_after_verify

    assert register(client, email="unverified@example.com").status_code == 202
    old_code = fake_email_client.code_for("unverified@example.com")
    first_resend = client.post(
        f"{AUTH}/verify-email/resend", json={"email": "unverified@example.com"}
    )
    new_code = fake_email_client.code_for("unverified@example.com")
    assert first_resend.status_code == 202
    assert old_code != new_code
    assert_error(verify(client, "unverified@example.com", old_code), 400, "INVALID_OR_EXPIRED_CODE")
    assert verify(client, "unverified@example.com", new_code).status_code == 200

    assert register(client, email="cooldown@example.com").status_code == 202
    first = client.post(f"{AUTH}/verify-email/resend", json={"email": "cooldown@example.com"})
    second = client.post(f"{AUTH}/verify-email/resend", json={"email": "cooldown@example.com"})
    assert first.status_code == 202
    assert_error(second, 429, "RATE_LIMITED")
    assert int(second.headers["retry-after"]) > 0
    clock.advance(timedelta(seconds=61))
    assert (
        client.post(
            f"{AUTH}/verify-email/resend", json={"email": "cooldown@example.com"}
        ).status_code
        == 202
    )


def test_resend_rate_limits_five_per_hour(client: TestClient, clock: ManualClock) -> None:
    assert register(client, email="hourly@example.com").status_code == 202
    for attempt in range(5):
        response = client.post(f"{AUTH}/verify-email/resend", json={"email": "hourly@example.com"})
        assert response.status_code == 202
        if attempt < 4:
            clock.advance(timedelta(seconds=61))

    limited = client.post(f"{AUTH}/verify-email/resend", json={"email": "hourly@example.com"})
    assert_error(limited, 429, "RATE_LIMITED")
    assert int(limited.headers["retry-after"]) > 0


def test_register_rate_limits_email_and_ip_with_retry_after(
    client: TestClient, clock: ManualClock
) -> None:
    for _ in range(3):
        assert register(client, email="limited@example.com").status_code == 202
    email_limited = register(client, email="limited@example.com")
    email_error = assert_error(email_limited, 429, "RATE_LIMITED")
    assert email_error["fields"] is None
    assert int(email_limited.headers["retry-after"]) > 0

    clock.advance(timedelta(hours=1, seconds=1))
    for index in range(5):
        assert register(client, email=f"ip-{index}@example.com").status_code == 202
    ip_limited = register(client, email="ip-over-limit@example.com")
    assert_error(ip_limited, 429, "RATE_LIMITED")
    assert int(ip_limited.headers["retry-after"]) > 0


def test_verify_rate_limit_returns_retry_after(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    assert register(client).status_code == 202
    for _ in range(10):
        assert_error(verify(client, "ada@example.com", "999999"), 400, "INVALID_OR_EXPIRED_CODE")

    limited = verify(client, "ada@example.com", "999999")

    assert_error(limited, 429, "RATE_LIMITED")
    assert int(limited.headers["retry-after"]) > 0


def test_require_email_verified_blocks_until_successful_verification(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    assert register(client).status_code == 202
    user = user_by_email(db_session, "ada@example.com")
    access_token, _ = create_access_token(user.id, user.token_version)
    headers = {"Authorization": f"Bearer {access_token}"}

    blocked = client.get("/__test__/verified", headers=headers)
    assert_error(blocked, 403, "EMAIL_NOT_VERIFIED")
    verified = verify(client, "ada@example.com", fake_email_client.code_for("ada@example.com"))
    assert verified.status_code == 200
    allowed = client.get(
        "/__test__/verified",
        headers={"Authorization": f"Bearer {verified.json()['access_token']}"},
    )
    assert allowed.status_code == 200


def test_sensitive_values_are_not_logged_or_written_to_audit_metadata(
    client: TestClient,
    fake_email_client: FakeEmailClient,
    db_session: Session,
    caplog: pytest.LogCaptureFixture,
) -> None:
    email = "sensitive@example.com"
    password = "secretpass1"
    assert (
        register(
            client,
            email=email,
            password=password,
            confirm_password=password,
        ).status_code
        == 202
    )
    code = fake_email_client.code_for(email)
    assert verify(client, email, code).status_code == 200

    assert password not in caplog.text
    assert code not in caplog.text
    assert email not in caplog.text
    logs = list(db_session.scalars(select(AuditLog).order_by(AuditLog.id)))
    assert [row.action for row in logs] == ["auth.registered", "auth.email_verified"]
    assert all(row.metadata_json == {} for row in logs)
    assert all(
        email not in str(row.metadata_json)
        and password not in str(row.metadata_json)
        and code not in str(row.metadata_json)
        for row in logs
    )


def test_verification_sends_one_welcome_email(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    assert register(client).status_code == 202
    code = fake_email_client.code_for("ada@example.com")
    assert verify(client, "ada@example.com", code).status_code == 200

    welcome = [
        message
        for message in fake_email_client.for_address("ada@example.com")
        if message.subject == "Welcome to PaySplit"
    ]
    assert len(welcome) == 1
    assert "Finish setting up" in welcome[0].text


def test_a_failed_verification_is_audited(client: TestClient, db_session: Session) -> None:
    assert register(client).status_code == 202
    assert_error(verify(client, "ada@example.com", "999999"), 400, "INVALID_OR_EXPIRED_CODE")

    db_session.expire_all()
    failures = db_session.scalars(
        select(AuditLog).where(AuditLog.action == "auth.verification_failed")
    ).all()
    assert len(failures) == 1
