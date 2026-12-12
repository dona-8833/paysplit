"""Contract tests for FR-25 account settings and the FR-24 notification log and unsubscribe."""

from datetime import timedelta
from uuid import UUID, uuid4

from conftest import ManualClock
from fakes.email import FakeEmailClient
from fastapi.testclient import TestClient
from httpx2 import Response
from split_helpers import make_user, pay_salary
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.modules.auth.models import RefreshSession
from app.modules.notifications.models import Notification, NotificationPreference
from app.modules.notifications.unsubscribe import make_token
from app.modules.salary_account.models import SalaryAccount
from app.modules.transactions.models import Transaction
from app.modules.users.models import AccountClosureRequest, User

AUTH = "/api/v1/auth"
ME = "/api/v1/me"
PASSWORD = "analytical1"
NEW_PASSWORD = "difference2"
FRONTEND = {"Origin": "http://localhost:5173"}


def with_password(db_session: Session, user: User) -> User:
    user.password_hash = hash_password(PASSWORD)
    db_session.commit()
    return user


def sign_in(client: TestClient, email: str, password: str = PASSWORD) -> dict[str, str]:
    response = client.post(
        f"{AUTH}/login", json={"email": email, "password": password}, headers=FRONTEND
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def step_up(client: TestClient, auth: dict[str, str], password: str = PASSWORD) -> str:
    response = client.post(f"{AUTH}/step-up", json={"password": password}, headers=auth)
    assert response.status_code == 200, response.text
    assert response.json()["expires_in"] == 300
    return str(response.json()["step_up_token"])


def stepped(auth: dict[str, str], token: str) -> dict[str, str]:
    return {**auth, "X-Step-Up-Token": token}


def error_code(response: Response) -> str:
    return str(response.json()["error"]["code"])


def unverified_user(db_session: Session) -> User:
    """Signed up and verified, but identity verification hasn't started: names can change."""
    user = make_user(db_session, approved=False)
    return with_password(db_session, user)


# --- Step-up ---


def test_step_up_rejects_a_wrong_password(client: TestClient, db_session: Session) -> None:
    user = unverified_user(db_session)
    auth = sign_in(client, user.email)

    response = client.post(f"{AUTH}/step-up", json={"password": "wrong-one-1"}, headers=auth)

    assert response.status_code == 401
    assert error_code(response) == "INVALID_PASSWORD"


def test_step_up_is_rate_limited(client: TestClient, db_session: Session) -> None:
    user = unverified_user(db_session)
    auth = sign_in(client, user.email)
    for _ in range(5):
        client.post(f"{AUTH}/step-up", json={"password": "wrong-one-1"}, headers=auth)

    response = client.post(f"{AUTH}/step-up", json={"password": PASSWORD}, headers=auth)

    assert response.status_code == 429


# --- Profile ---


def test_profile_reports_what_can_be_edited(client: TestClient, db_session: Session) -> None:
    open_user = unverified_user(db_session)
    body = client.get(f"{ME}/profile", headers=sign_in(client, open_user.email)).json()
    assert body["name_editable"] is True
    assert body["country_editable"] is True
    assert body["name_locked_reason"] is None
    assert body["country_name"] == "Nigeria"
    assert body["email_masked"].startswith(open_user.email[0] + "***@")
    assert body["pending_email_change"] is None

    verified = with_password(db_session, make_user(db_session))
    body = client.get(f"{ME}/profile", headers=sign_in(client, verified.email)).json()
    assert body["name_editable"] is False
    assert body["country_editable"] is False
    assert body["name_locked_reason"]


def test_names_change_until_verification_starts(client: TestClient, db_session: Session) -> None:
    open_user = unverified_user(db_session)
    response = client.patch(
        f"{ME}/profile",
        json={"first_name": "  Augusta  ", "last_name": "King"},
        headers=sign_in(client, open_user.email),
    )
    assert response.status_code == 200, response.text
    assert (response.json()["first_name"], response.json()["last_name"]) == ("Augusta", "King")

    verified = with_password(db_session, make_user(db_session))
    response = client.patch(
        f"{ME}/profile", json={"first_name": "Someone"}, headers=sign_in(client, verified.email)
    )
    assert response.status_code == 409
    assert error_code(response) == "PROFILE_NAME_LOCKED"


def test_a_phone_change_needs_a_single_use_step_up_token(
    client: TestClient, db_session: Session
) -> None:
    user = unverified_user(db_session)
    auth = sign_in(client, user.email)

    response = client.patch(f"{ME}/profile", json={"phone": "08031112222"}, headers=auth)
    assert response.status_code == 403
    assert error_code(response) == "STEP_UP_REQUIRED"

    token = step_up(client, auth)
    response = client.patch(
        f"{ME}/profile", json={"phone": "08031112222"}, headers=stepped(auth, token)
    )
    assert response.status_code == 200, response.text
    assert response.json()["phone_e164"] == "+2348031112222"

    response = client.patch(
        f"{ME}/profile", json={"phone": "08039998888"}, headers=stepped(auth, token)
    )
    assert response.status_code == 403
    assert error_code(response) == "STEP_UP_REQUIRED"


def test_an_unchanged_phone_needs_no_step_up(client: TestClient, db_session: Session) -> None:
    user = unverified_user(db_session)
    response = client.patch(
        f"{ME}/profile", json={"phone": "+2348034567890"}, headers=sign_in(client, user.email)
    )
    assert response.status_code == 200


def test_step_up_tokens_expire(client: TestClient, db_session: Session, clock: ManualClock) -> None:
    user = unverified_user(db_session)
    auth = sign_in(client, user.email)
    token = step_up(client, auth)
    clock.advance(timedelta(seconds=301))

    response = client.patch(
        f"{ME}/profile", json={"phone": "08031112222"}, headers=stepped(auth, token)
    )

    assert response.status_code == 403
    assert error_code(response) == "STEP_UP_REQUIRED"


# --- Password ---


def test_password_change_validates_and_signs_other_devices_out(
    client: TestClient, db_session: Session
) -> None:
    user = unverified_user(db_session)
    other_device = TestClient(client.app)
    sign_in(other_device, user.email)
    auth = sign_in(client, user.email)
    body = {"current_password": PASSWORD, "new_password": NEW_PASSWORD}

    wrong = {**body, "current_password": "not-it-123", "confirm_password": NEW_PASSWORD}
    assert error_code(client.put(f"{AUTH}/password", json=wrong, headers=auth)) == (
        "INVALID_PASSWORD"
    )
    same = {**body, "new_password": PASSWORD, "confirm_password": PASSWORD}
    response = client.put(f"{AUTH}/password", json=same, headers=auth)
    assert response.status_code == 422
    assert "new_password" in response.json()["error"]["fields"]
    mismatch = {**body, "confirm_password": "something9"}
    response = client.put(f"{AUTH}/password", json=mismatch, headers=auth)
    assert response.status_code == 422
    assert "confirm_password" in response.json()["error"]["fields"]

    response = client.put(
        f"{AUTH}/password", json={**body, "confirm_password": NEW_PASSWORD}, headers=auth
    )
    assert response.status_code == 204

    # The old access token is revoked everywhere; this device refreshes from its cookie.
    assert client.get(f"{AUTH}/me", headers=auth).status_code == 401
    assert client.post(f"{AUTH}/refresh", headers=FRONTEND).status_code == 200
    assert other_device.post(f"{AUTH}/refresh", headers=FRONTEND).status_code == 401
    sign_in(client, user.email, NEW_PASSWORD)
    alerts = db_session.scalars(
        select(Notification).where(
            Notification.user_id == user.id, Notification.type == "security_alert"
        )
    ).all()
    # One email and one in-app alert for the bell.
    assert sorted(alert.channel for alert in alerts) == ["email", "in_app"]


# --- Email change ---


def test_email_change_confirms_with_a_code_sent_to_the_new_address(
    client: TestClient, db_session: Session, fake_email_client: FakeEmailClient
) -> None:
    user = unverified_user(db_session)
    old_email = user.email
    other_device = TestClient(client.app)
    sign_in(other_device, old_email)
    auth = sign_in(client, old_email)
    new_email = f"new-{uuid4().hex[:8]}@example.com"

    response = client.post(f"{ME}/email-change", json={"new_email": new_email}, headers=auth)
    assert error_code(response) == "STEP_UP_REQUIRED"

    response = client.post(
        f"{ME}/email-change",
        json={"new_email": f"  {new_email.upper()} "},
        headers=stepped(auth, step_up(client, auth)),
    )
    assert response.status_code == 202, response.text
    assert response.json()["new_email_masked"] == f"n***@{new_email.split('@')[1]}"
    pending = client.get(f"{ME}/profile", headers=auth).json()["pending_email_change"]
    assert pending["new_email_masked"] == response.json()["new_email_masked"]
    code = fake_email_client.code_for(new_email)

    wrong = "000000" if code != "000000" else "111111"
    response = client.post(f"{ME}/email-change/confirm", json={"code": wrong}, headers=auth)
    assert response.status_code == 400
    assert error_code(response) == "INVALID_OR_EXPIRED_CODE"

    response = client.post(f"{ME}/email-change/confirm", json={"code": code}, headers=auth)
    assert response.status_code == 200, response.text
    assert response.json()["email"] == new_email

    assert client.get(f"{AUTH}/me", headers=auth).status_code == 401
    assert client.post(f"{AUTH}/refresh", headers=FRONTEND).status_code == 200
    assert other_device.post(f"{AUTH}/refresh", headers=FRONTEND).status_code == 401
    sign_in(client, new_email)


def test_email_change_rejects_the_current_and_a_taken_address(
    client: TestClient, db_session: Session, fake_email_client: FakeEmailClient
) -> None:
    user = unverified_user(db_session)
    taken = make_user(db_session, approved=False).email
    auth = sign_in(client, user.email)

    response = client.post(
        f"{ME}/email-change",
        json={"new_email": user.email},
        headers=stepped(auth, step_up(client, auth)),
    )
    assert response.status_code == 422

    response = client.post(
        f"{ME}/email-change",
        json={"new_email": taken},
        headers=stepped(auth, step_up(client, auth)),
    )
    assert response.status_code == 202  # doesn't reveal that the address is taken
    code = fake_email_client.code_for(taken)
    response = client.post(f"{ME}/email-change/confirm", json={"code": code}, headers=auth)
    assert response.status_code == 409
    assert error_code(response) == "EMAIL_TAKEN"


def test_email_change_codes_lock_after_five_wrong_tries(
    client: TestClient, db_session: Session, fake_email_client: FakeEmailClient
) -> None:
    user = unverified_user(db_session)
    auth = sign_in(client, user.email)
    new_email = f"new-{uuid4().hex[:8]}@example.com"
    client.post(
        f"{ME}/email-change",
        json={"new_email": new_email},
        headers=stepped(auth, step_up(client, auth)),
    )
    code = fake_email_client.code_for(new_email)
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        client.post(f"{ME}/email-change/confirm", json={"code": wrong}, headers=auth)

    response = client.post(f"{ME}/email-change/confirm", json={"code": code}, headers=auth)

    assert error_code(response) == "INVALID_OR_EXPIRED_CODE"


def test_a_pending_email_change_can_be_cancelled(
    client: TestClient, db_session: Session, fake_email_client: FakeEmailClient
) -> None:
    user = unverified_user(db_session)
    auth = sign_in(client, user.email)
    new_email = f"new-{uuid4().hex[:8]}@example.com"
    client.post(
        f"{ME}/email-change",
        json={"new_email": new_email},
        headers=stepped(auth, step_up(client, auth)),
    )

    assert client.delete(f"{ME}/email-change", headers=auth).status_code == 204

    assert client.get(f"{ME}/profile", headers=auth).json()["pending_email_change"] is None
    code = fake_email_client.code_for(new_email)
    response = client.post(f"{ME}/email-change/confirm", json={"code": code}, headers=auth)
    assert error_code(response) == "INVALID_OR_EXPIRED_CODE"


# --- Closure ---


def close(
    client: TestClient, auth: dict[str, str], key: str | None = None, **body: object
) -> Response:
    payload = {"reason_code": "not_using", "confirm_text": "CLOSE", **body}
    headers = {**stepped(auth, step_up(client, auth)), "Idempotency-Key": key or str(uuid4())}
    return client.post(f"{ME}/closure", json=payload, headers=headers)


def test_an_empty_account_closes_at_once(client: TestClient, db_session: Session) -> None:
    user = with_password(db_session, make_user(db_session))
    auth = sign_in(client, user.email)
    overview = client.get(f"{ME}/closure", headers=auth).json()
    assert overview["state"] == "open"
    assert overview["can_close_now"] is True
    assert overview["requires_support"] is False
    assert overview["retention_note"]

    response = close(client, auth, reason_text="  ")

    assert response.status_code == 200, response.text
    assert response.json() == {"state": "closed"}
    db_session.expire_all()
    assert db_session.get(User, user.id).status == "closed"  # type: ignore[union-attr]
    account = db_session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    assert account is not None and account.status == "closed"
    live = db_session.scalars(
        select(RefreshSession).where(
            RefreshSession.principal_id == user.id, RefreshSession.revoked_at.is_(None)
        )
    ).all()
    assert live == []
    assert client.get(f"{AUTH}/me", headers=auth).status_code == 401
    response = client.post(
        f"{AUTH}/login", json={"email": user.email, "password": PASSWORD}, headers=FRONTEND
    )
    assert response.status_code == 403
    assert error_code(response) == "ACCOUNT_CLOSED"


def test_closing_with_money_left_waits_for_support(client: TestClient, db_session: Session) -> None:
    user = with_password(db_session, make_user(db_session))
    pay_salary(db_session, user.id, 50_000_00)
    auth = sign_in(client, user.email)
    overview = client.get(f"{ME}/closure", headers=auth).json()
    assert overview["requires_support"] is True
    assert overview["can_close_now"] is False
    assert overview["balances"]["salary_account_minor"] == 50_000_00

    key = str(uuid4())
    response = close(client, auth, key=key, reason_code="switching")
    assert response.status_code == 200, response.text
    assert response.json()["state"] == "closing"
    request_id = response.json()["request"]["id"]

    # A retry with the same key gets the same answer, without a new step-up token.
    retried = client.post(
        f"{ME}/closure",
        json={"reason_code": "switching", "confirm_text": "CLOSE"},
        headers={**auth, "Idempotency-Key": key},
    )
    assert retried.json()["request"]["id"] == request_id
    assert error_code(close(client, auth)) == "CLOSURE_ALREADY_REQUESTED"

    # Money can come in but not go out.
    capabilities = client.get(f"{ME}/onboarding", headers=auth).json()["capabilities"]
    assert capabilities["run_split_now"]["reason_code"] == "ACCOUNT_CLOSING"
    assert capabilities["beneficiary_transfer"]["reason_code"] == "ACCOUNT_CLOSING"
    assert capabilities["receive_salary"]["allowed"] is True

    assert client.get(f"{ME}/closure", headers=auth).json()["state"] == "closing"
    response = client.delete(f"{ME}/closure", headers=auth)
    assert error_code(response) == "STEP_UP_REQUIRED"
    response = client.delete(f"{ME}/closure", headers=stepped(auth, step_up(client, auth)))
    assert response.status_code == 204
    capabilities = client.get(f"{ME}/onboarding", headers=auth).json()["capabilities"]
    assert capabilities["run_split_now"]["allowed"] is True
    db_session.expire_all()
    row = db_session.get(AccountClosureRequest, UUID(request_id))
    assert row is not None and row.status == "cancelled"


def test_closure_is_blocked_while_transfers_are_in_flight(
    client: TestClient, db_session: Session
) -> None:
    user = with_password(db_session, make_user(db_session))
    db_session.add(
        Transaction(
            user_id=user.id,
            reference=f"T{uuid4().hex[:12]}",
            type="beneficiary_transfer",
            status="processing",
            direction="out",
            description="To Mum",
            amount_minor=1000,
        )
    )
    db_session.commit()
    auth = sign_in(client, user.email)

    response = close(client, auth)

    assert response.status_code == 409
    assert error_code(response) == "CLOSURE_BLOCKED"
    blockers = response.json()["error"]["details"]["blockers"]
    assert blockers[0]["link"]["kind"] == "transactions"


def test_closure_needs_the_confirmation_word_and_a_key(
    client: TestClient, db_session: Session
) -> None:
    user = with_password(db_session, make_user(db_session))
    auth = sign_in(client, user.email)

    assert close(client, auth, confirm_text="close please").status_code == 422
    assert close(client, auth, reason_code="bored").status_code == 422
    response = client.post(
        f"{ME}/closure",
        json={"reason_code": "other", "confirm_text": "CLOSE"},
        headers=stepped(auth, step_up(client, auth)),
    )
    assert error_code(response) == "IDEMPOTENCY_KEY_REQUIRED"


# --- Notifications ---


def test_the_notification_log_pages_with_a_cursor(client: TestClient, db_session: Session) -> None:
    user = unverified_user(db_session)
    for index in range(5):
        db_session.add(
            Notification(
                user_id=user.id,
                event_key=f"test:{index}:{uuid4()}",
                channel="email",
                type="salary_received",
                template="salary_received",
                status="sent",
                payload={},
            )
        )
    db_session.commit()
    auth = sign_in(client, user.email)

    first = client.get(f"{ME}/notifications?limit=3", headers=auth).json()
    assert len(first["items"]) == 3
    assert first["items"][0]["type_label"]
    assert first["next_cursor"]
    second = client.get(
        f"{ME}/notifications", params={"limit": 3, "cursor": first["next_cursor"]}, headers=auth
    ).json()
    assert len(second["items"]) == 2
    assert second["next_cursor"] is None
    seen = {item["id"] for item in first["items"]} | {item["id"] for item in second["items"]}
    assert len(seen) == 5
    bad = client.get(f"{ME}/notifications", params={"cursor": "nonsense"}, headers=auth)
    assert bad.status_code == 400


def test_an_unsubscribe_link_turns_one_optional_type_off(
    client: TestClient, db_session: Session
) -> None:
    user = unverified_user(db_session)
    token = make_token(user.id, "salary_received", "email")
    url = "/api/v1/notifications/unsubscribe"

    preview = client.get(url, params={"token": token})
    assert preview.status_code == 200
    assert preview.json()["enabled"] is True
    response = client.post(url, params={"token": token})
    assert response.status_code == 200
    assert response.json()["enabled"] is False
    assert client.post(url, params={"token": token}).status_code == 200  # repeat is harmless

    db_session.expire_all()
    row = db_session.get(NotificationPreference, (user.id, "salary_received", "email"))
    assert row is not None and row.enabled is False


def test_unsubscribe_links_cannot_touch_mandatory_types(
    client: TestClient, db_session: Session
) -> None:
    user = unverified_user(db_session)
    url = "/api/v1/notifications/unsubscribe"

    for token in (make_token(user.id, "security_alert", "email"), "not-a-token"):
        response = client.post(url, params={"token": token})
        assert response.status_code == 400
        assert error_code(response) == "UNSUBSCRIBE_LINK_INVALID"
