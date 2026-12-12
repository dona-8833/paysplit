"""Emails when money moves: salary received and the split's summary, sent once committed."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fakes.email import FakeEmailClient
from fastapi.testclient import TestClient
from split_helpers import activate, make_user, new_rule, new_wallet
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.notifications.models import Notification, NotificationPreference
from app.modules.salary_account import inbound
from app.modules.salary_account.models import SalaryAccount
from app.modules.users.models import User

# The test users' salary day is the 25th: this credit splits automatically.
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


def receive_salary(db_session: Session, user: User, amount_minor: int) -> None:
    account = db_session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    assert account is not None
    credit = inbound.InboundCredit(
        provider="fake",
        reference=f"ref-{uuid4()}",
        amount_minor=amount_minor,
        sender_name="Talent Nation",
        paid_at=ON_SALARY_DAY,
    )
    inbound.ingest(db_session, account, credit)


def test_salary_and_split_emails_are_sent_once_committed(
    api: TestClient, db_session: Session, user: User, fake_email_client: FakeEmailClient
) -> None:
    activate(api, new_rule(api, new_wallet(api, "Rent")["id"], value=100_000_00)["id"])

    receive_salary(db_session, user, 500_000_00)
    assert fake_email_client.for_address(user.email) == []  # nothing before the commit
    db_session.commit()

    sent = {message.subject: message for message in fake_email_client.for_address(user.email)}
    assert set(sent) == {"Your salary has arrived", "Your split is complete"}
    salary = sent["Your salary has arrived"]
    # One line per detail with a blank line between, and the date in Lagos time (12:00 UTC).
    assert "\n\nAmount: ₦500,000\n\nFrom: Talent Nation\n\n" in salary.text
    assert "Date: 26 November 2026, 1:00 PM" in salary.text
    split = sent["Your split is complete"].text
    assert "Rent wallet: ₦100,000\n\nTotal moved: ₦100,000" in split
    assert "Left in salary account: ₦400,000" in split
    assert "Date: " in split
    # No unsubscribe link or header: the switch on the profile page turns these off.
    for message in sent.values():
        assert "nsubscribe" not in message.text and "nsubscribe" not in message.html


def test_a_switched_off_email_is_not_sent(
    api: TestClient, db_session: Session, user: User, fake_email_client: FakeEmailClient
) -> None:
    db_session.add(
        NotificationPreference(
            user_id=user.id, type="salary_received", channel="email", enabled=False
        )
    )
    db_session.commit()

    receive_salary(db_session, user, 500_000_00)
    db_session.commit()

    assert fake_email_client.for_address(user.email) == []
    row = db_session.scalar(select(Notification).where(Notification.type == "salary_received"))
    assert row is not None and row.suppressed_reason == "user_preference"


def test_nothing_is_sent_when_the_credit_is_rolled_back(
    db_session: Session, user: User, fake_email_client: FakeEmailClient
) -> None:
    receive_salary(db_session, user, 500_000_00)
    db_session.rollback()
    db_session.commit()

    assert fake_email_client.for_address(user.email) == []


def test_customer_names_are_escaped_in_the_html(
    api: TestClient, db_session: Session, user: User, fake_email_client: FakeEmailClient
) -> None:
    wallet = new_wallet(api, "<b>Rent</b>")
    activate(api, new_rule(api, wallet["id"], value=100_000_00)["id"])

    receive_salary(db_session, user, 500_000_00)
    db_session.commit()

    split = next(
        m for m in fake_email_client.for_address(user.email) if m.subject.startswith("Your split")
    )
    assert "<b>Rent</b>" not in split.html
    assert "&lt;b&gt;Rent&lt;/b&gt; wallet" in split.html
