"""Account emails go out once the work that queued them commits (DoD-28), never on a rollback."""

from datetime import UTC, datetime
from uuid import uuid4

from fakes.email import FakeEmailClient
from sqlalchemy.orm import Session

from app.modules.auth.service import queue_security_alert
from app.modules.users.models import User

SUBJECT = "Security alert on your PaySplit account"


def make_user(db_session: Session) -> User:
    user = User(
        email=f"{uuid4()}@example.com",
        password_hash="x",
        first_name="Ada",
        last_name="Obi",
        email_verified_at=datetime.now(UTC),
    )
    db_session.add(user)
    db_session.commit()
    return user


def test_a_security_change_is_emailed_after_the_commit(
    db_session: Session, notification_delivery: FakeEmailClient
) -> None:
    user = make_user(db_session)

    queue_security_alert(db_session, user, "password_changed")
    assert notification_delivery.for_address(user.email) == []  # nothing before the commit
    db_session.commit()

    sent = notification_delivery.for_address(user.email)
    assert [message.subject for message in sent] == [SUBJECT]
    assert "Your password was changed." in sent[0].text
    assert "contact support" in sent[0].text


def test_a_rolled_back_security_change_sends_nothing(
    db_session: Session, notification_delivery: FakeEmailClient
) -> None:
    user = make_user(db_session)

    queue_security_alert(db_session, user, "phone_changed")
    db_session.rollback()

    assert notification_delivery.for_address(user.email) == []
