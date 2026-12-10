"""Starting a verification while one is open: reuse the link or start fresh, never get stuck."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.integrations.kyc.base import ProviderSession
from app.modules.kyc import service
from app.modules.kyc.models import KycVerification
from app.modules.users.models import User


@pytest.fixture(autouse=True)
def fake_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    # Independent of a local .env.
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("KYC_PROVIDER", "fake")
    monkeypatch.setenv("KYC_MAX_SESSIONS_PER_DAY", "10")


@pytest.fixture
def user(db_session: Session) -> User:
    row = User(
        email=f"{uuid4()}@example.com",
        password_hash="x",
        first_name="Ada",
        last_name="Obi",
        country_code="NG",
        phone_e164="+2348034567890",
    )
    db_session.add(row)
    db_session.commit()
    return row


def start(db_session: Session, user: User, method: str = "document") -> KycVerification:
    row = asyncio.run(service.create(db_session, user, method))
    db_session.commit()
    return row


def provider_says(row: KycVerification, status: str) -> None:
    service._fake.set_status(row.provider_session_id or "", status, "not_started", "not_started")


def statuses(db_session: Session, user: User) -> list[str]:
    db_session.expire_all()
    rows = db_session.scalars(
        select(KycVerification)
        .where(KycVerification.user_id == user.id)
        .order_by(KycVerification.created_at)
    )
    return [row.overall_status for row in rows]


def test_a_fresh_unstarted_session_is_reused(db_session: Session, user: User) -> None:
    first = start(db_session, user)
    again = start(db_session, user)
    assert again.id == first.id
    assert statuses(db_session, user) == ["in_progress"]


def test_an_old_unstarted_session_gets_a_fresh_link(db_session: Session, user: User) -> None:
    first = start(db_session, user)
    first.created_at = datetime.now(UTC) - timedelta(minutes=31)
    db_session.commit()

    again = start(db_session, user)

    assert again.id != first.id
    assert again.provider_session_url != first.provider_session_url
    assert statuses(db_session, user) == ["superseded", "in_progress"]


@pytest.mark.parametrize("provider_status", ["Abandoned", "Expired"])
def test_abandoned_or_expired_sessions_are_replaced(
    db_session: Session, user: User, provider_status: str
) -> None:
    first = start(db_session, user)
    provider_says(first, provider_status)

    again = start(db_session, user)

    assert again.id != first.id
    assert statuses(db_session, user) == ["superseded", "in_progress"]


def test_a_resubmission_continues_in_the_same_session(db_session: Session, user: User) -> None:
    first = start(db_session, user)
    provider_says(first, "Resubmitted")
    assert start(db_session, user).id == first.id
    assert statuses(db_session, user) == ["action_required"]


def test_a_session_in_review_blocks_a_new_one(db_session: Session, user: User) -> None:
    first = start(db_session, user)
    provider_says(first, "In Review")
    with pytest.raises(AppError) as error:
        start(db_session, user)
    assert error.value.code == "VERIFICATION_IN_PROGRESS"


def test_a_verification_started_with_a_retired_method_is_continued(
    db_session: Session, user: User
) -> None:
    # Nigeria used to offer "bvn"/"nin"; an open one carries on under "document", never blocked.
    first = start(db_session, user)
    first.method = "bvn"
    db_session.commit()
    provider_says(first, "In Progress")

    again = start(db_session, user, "document")

    assert again.id == first.id and again.method == "document"
    assert statuses(db_session, user) == ["in_progress"]


def test_unsupported_methods_are_refused(db_session: Session, user: User) -> None:
    with pytest.raises(AppError) as error:
        start(db_session, user, "bvn")
    assert error.value.code == "VALIDATION_ERROR"


def test_a_changed_workflow_gets_a_fresh_session(db_session: Session, user: User) -> None:
    first = start(db_session, user)
    first.workflow_id = "an-older-workflow"
    db_session.commit()
    assert start(db_session, user).id != first.id


def test_superseded_sessions_ignore_later_provider_updates(db_session: Session, user: User) -> None:
    first = start(db_session, user)
    provider_says(first, "Abandoned")
    start(db_session, user)

    old = db_session.get(KycVerification, first.id)
    assert old is not None
    service._fake.set_status(old.provider_session_id or "", "Approved")
    decision = asyncio.run(service.provider().get_decision(old.provider_session_id or ""))
    service.apply_decision(db_session, old, decision, "webhook")
    db_session.commit()

    assert statuses(db_session, user) == ["superseded", "in_progress"]


def provider_reuses_sessions(monkeypatch: pytest.MonkeyPatch, row: KycVerification) -> None:
    """Make the provider hand back `row`'s session, as Didit does for a user's active session."""
    reused = ProviderSession(
        row.provider_session_id or "", row.provider_session_url or "", "Not Started"
    )

    async def create_session(*_: object) -> ProviderSession:
        return reused

    monkeypatch.setattr(service._fake, "create_session", create_session)


def test_provider_returning_the_same_stale_session_reuses_its_row(
    db_session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = start(db_session, user)
    first.created_at = datetime.now(UTC) - timedelta(minutes=31)
    db_session.commit()
    provider_reuses_sessions(monkeypatch, first)

    again = start(db_session, user)

    assert again.id == first.id
    assert statuses(db_session, user) == ["in_progress"]


def test_a_legacy_session_returned_by_the_provider_takes_the_current_method(
    db_session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = start(db_session, user)
    first.method = "nin"
    first.created_at = datetime.now(UTC) - timedelta(minutes=31)
    db_session.commit()
    provider_reuses_sessions(monkeypatch, first)

    again = start(db_session, user)

    assert again.id == first.id and again.method == "document"
    assert statuses(db_session, user) == ["in_progress"]
