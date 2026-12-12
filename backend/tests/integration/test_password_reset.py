"""Forgot password: a single-use emailed link sets a new password and signs every device out."""

import re
from datetime import timedelta

from fakes.email import FakeEmailClient
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import verify_password
from app.modules.auth.models import AuthToken
from app.modules.users.models import User

AUTH = "/api/v1/auth"
EMAIL = "ada@example.com"
PASSWORD = "analytical1"


def signed_up(client: TestClient, emails: FakeEmailClient) -> dict[str, str]:
    client.post(
        f"{AUTH}/register",
        json={
            "first_name": "Ada",
            "last_name": "Lovelace",
            "email": EMAIL,
            "password": PASSWORD,
            "confirm_password": PASSWORD,
        },
    )
    verified = client.post(
        f"{AUTH}/verify-email", json={"email": EMAIL, "code": emails.code_for(EMAIL)}
    )
    return {"Authorization": f"Bearer {verified.json()['access_token']}"}


def reset_token(emails: FakeEmailClient) -> str:
    message = emails.latest(EMAIL)
    assert message.subject == "Reset your PaySplit password"
    match = re.search(r"/reset-password#token=([\w-]+)", message.text)
    assert match is not None
    return match.group(1)


def test_a_reset_link_sets_a_new_password_once_and_signs_everyone_out(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    headers = signed_up(client, fake_email_client)

    asked = client.post(f"{AUTH}/forgot-password", json={"email": "ADA@example.com"})
    assert asked.status_code == 202
    token = reset_token(fake_email_client)
    # Only a hash of the token is stored.
    assert not db_session.scalars(select(AuthToken).where(AuthToken.token_hash == token)).all()

    check = client.post(f"{AUTH}/reset-password/check", json={"token": token})
    assert check.json() == {"valid": True, "email_masked": "a***@example.com"}

    done = client.post(
        f"{AUTH}/reset-password",
        json={"token": token, "new_password": "difference2", "confirm_password": "difference2"},
    )
    assert done.status_code == 204

    user = db_session.scalar(select(User).where(User.email == EMAIL))
    assert user is not None
    db_session.refresh(user)
    assert verify_password("difference2", user.password_hash)
    assert client.get(f"{AUTH}/me", headers=headers).status_code == 401
    login = client.post(f"{AUTH}/login", json={"email": EMAIL, "password": "difference2"})
    assert login.status_code == 200

    again = client.post(
        f"{AUTH}/reset-password",
        json={"token": token, "new_password": "another333", "confirm_password": "another333"},
    )
    assert again.json()["error"]["code"] == "RESET_LINK_INVALID"


def test_unknown_emails_get_the_same_reply_and_no_email(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    reply = client.post(f"{AUTH}/forgot-password", json={"email": "nobody@example.com"})

    assert reply.status_code == 202
    assert reply.json() == {"reset": "sent"}
    assert fake_email_client.for_address("nobody@example.com") == []


def test_a_newer_link_replaces_the_older_one(
    client: TestClient, fake_email_client: FakeEmailClient
) -> None:
    signed_up(client, fake_email_client)
    client.post(f"{AUTH}/forgot-password", json={"email": EMAIL})
    first = reset_token(fake_email_client)
    client.post(f"{AUTH}/forgot-password", json={"email": EMAIL})
    second = reset_token(fake_email_client)

    old = client.post(f"{AUTH}/reset-password/check", json={"token": first})
    assert old.status_code == 400
    assert old.json()["error"]["code"] == "RESET_LINK_INVALID"
    new = client.post(f"{AUTH}/reset-password/check", json={"token": second})
    assert new.status_code == 200


def test_expired_links_and_weak_passwords_are_refused(
    client: TestClient, fake_email_client: FakeEmailClient, db_session: Session
) -> None:
    signed_up(client, fake_email_client)
    client.post(f"{AUTH}/forgot-password", json={"email": EMAIL})
    token = reset_token(fake_email_client)

    weak = client.post(
        f"{AUTH}/reset-password",
        json={"token": token, "new_password": "onlyletters", "confirm_password": "onlyletters"},
    )
    assert weak.status_code == 422
    assert "new_password" in weak.json()["error"]["fields"]
    mismatch = client.post(
        f"{AUTH}/reset-password",
        json={"token": token, "new_password": "difference2", "confirm_password": "difference3"},
    )
    assert "confirm_password" in mismatch.json()["error"]["fields"]

    row = db_session.scalar(select(AuthToken).where(AuthToken.purpose == "reset_password"))
    assert row is not None
    row.expires_at = row.created_at - timedelta(minutes=1)
    db_session.commit()
    expired = client.post(f"{AUTH}/reset-password/check", json={"token": token})
    assert expired.json()["error"]["code"] == "RESET_LINK_INVALID"
