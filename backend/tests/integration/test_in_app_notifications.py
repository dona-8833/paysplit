"""In-app notifications: the header bell's inbox, unread count and read state."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fakes.email import FakeEmailClient
from fastapi.testclient import TestClient
from split_helpers import activate, make_user, new_rule, new_wallet
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.notifications.models import NotificationPreference
from app.modules.salary_account import inbound
from app.modules.salary_account.models import SalaryAccount
from app.modules.users.models import User

INBOX = "/api/v1/me/notifications/inbox"
ON_SALARY_DAY = datetime(2026, 11, 26, 12, tzinfo=UTC)


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("LIMITS", "{}")


@pytest.fixture
def user(db_session: Session) -> User:
    return make_user(db_session)


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def receive_salary(
    db_session: Session, user: User, amount_minor: int = 500_000_00, month: int = 11
) -> None:
    account = db_session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    assert account is not None
    credit = inbound.InboundCredit(
        provider="fake",
        reference=f"ref-{uuid4()}",
        amount_minor=amount_minor,
        sender_name="Talent Nation",
        paid_at=ON_SALARY_DAY.replace(month=month),
    )
    inbound.ingest(db_session, account, credit)
    db_session.commit()


def test_salary_and_split_show_in_the_inbox_until_read(
    api: TestClient, db_session: Session, user: User
) -> None:
    activate(api, new_rule(api, new_wallet(api, "Rent")["id"], value=100_000_00)["id"])
    assert api.get("/api/v1/me/notifications/unread-count").json() == {"unread_count": 0}

    receive_salary(db_session, user)

    inbox = api.get(INBOX).json()
    assert inbox["unread_count"] == 2
    titles = {item["title"]: item for item in inbox["items"]}
    assert set(titles) == {"Salary received", "Salary split"}
    salary = titles["Salary received"]
    assert salary["message"] == "₦500,000 from Talent Nation arrived in your salary account."
    assert salary["link"] == "/transactions" and salary["read"] is False
    split = titles["Salary split"]
    assert split["message"] == (
        "₦100,000 moved by your split rules. ₦400,000 is left in your salary account."
    )
    assert split["link"].startswith("/splits/executions/")

    read = api.post(f"/api/v1/me/notifications/{salary['id']}/read")
    assert read.json() == {"unread_count": 1}
    assert api.post("/api/v1/me/notifications/read-all").json() == {"unread_count": 0}
    assert all(item["read"] for item in api.get(INBOX).json()["items"])

    # The email log stays emails only.
    log = api.get("/api/v1/me/notifications").json()["items"]
    assert {entry["channel"] for entry in log} == {"email"}


def test_a_switched_off_type_does_not_reach_the_bell(
    api: TestClient, db_session: Session, user: User
) -> None:
    db_session.add(
        NotificationPreference(
            user_id=user.id, type="salary_received", channel="in_app", enabled=False
        )
    )
    db_session.commit()

    receive_salary(db_session, user)

    assert api.get(INBOX).json() == {"items": [], "next_cursor": None, "unread_count": 0}


def test_in_app_is_a_channel_customers_can_switch(api: TestClient) -> None:
    preferences = api.get("/api/v1/me/notification-preferences").json()
    assert preferences["channels"][0] == {"key": "in_app", "label": "In-app", "available": True}
    response = api.put(
        "/api/v1/me/notification-preferences",
        json={"updates": [{"type": "split_summary", "channel": "in_app", "enabled": False}]},
    )
    assert response.status_code == 200, response.text


def test_customers_cannot_read_each_others_notifications(
    api: TestClient, db_session: Session, user: User
) -> None:
    other = make_user(db_session)
    receive_salary(db_session, other)
    token, _ = create_access_token(other.id, other.token_version)
    theirs = api.get(INBOX, headers={"Authorization": f"Bearer {token}"}).json()["items"][0]

    response = api.post(f"/api/v1/me/notifications/{theirs['id']}/read")
    assert response.status_code == 404
    assert api.get(INBOX).json()["items"] == []


def test_a_wallet_reaching_its_target_is_announced_once(
    api: TestClient, db_session: Session, user: User, fake_email_client: FakeEmailClient
) -> None:
    trip = api.post(
        "/api/v1/wallets",
        json={"name": "Trip", "category": "travel", "target_amount_minor": 150_000_00},
    ).json()
    activate(api, new_rule(api, trip["id"], value=100_000_00)["id"])

    receive_salary(db_session, user, month=9)  # ₦100,000 of ₦150,000: not yet
    receive_salary(db_session, user, month=10)  # ₦200,000: reached
    receive_salary(db_session, user, month=11)  # ₦300,000: already past it

    reached = [
        item for item in api.get(INBOX).json()["items"] if item["type"] == "wallet_target_reached"
    ]
    assert len(reached) == 1
    assert reached[0]["title"] == "Target reached"
    assert reached[0]["message"] == "Your Trip wallet reached its ₦150,000 target."
    emails = [m for m in fake_email_client.for_address(user.email) if "wallet target" in m.subject]
    assert len(emails) == 1
    assert "Target: ₦150,000" in emails[0].text and "Balance: ₦200,000" in emails[0].text
