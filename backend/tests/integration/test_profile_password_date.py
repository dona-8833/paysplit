"""The profile says when the password was last changed (Profile & Setting "Security")."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from split_helpers import make_user
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.audit.models import AuditLog
from app.modules.users.models import User


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")


@pytest.fixture
def user(db_session: Session) -> User:
    return make_user(db_session)


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def updated_at(api: TestClient) -> datetime:
    value = api.get("/api/v1/me/profile").json()["password_updated_at"]
    return datetime.fromisoformat(value).replace(tzinfo=UTC)


def log(db_session: Session, user: User, action: str, when: datetime) -> None:
    db_session.add(
        AuditLog(
            actor_type="user",
            action=action,
            target_type="user",
            target_id=user.id,
            metadata_json={},
            created_at=when,
        )
    )
    db_session.commit()


def test_a_password_never_changed_dates_from_signup(
    api: TestClient, db_session: Session, user: User
) -> None:
    db_session.refresh(user)
    assert updated_at(api) == user.created_at.replace(tzinfo=UTC)


def test_the_latest_change_or_reset_wins(api: TestClient, db_session: Session, user: User) -> None:
    changed = datetime(2026, 4, 24, 9, tzinfo=UTC)
    log(db_session, user, "auth.password_changed", changed - timedelta(days=30))
    log(db_session, user, "auth.password_reset", changed)
    # Other events, and other users' changes, don't count.
    log(db_session, user, "auth.password_check_failed", changed + timedelta(days=1))
    other = make_user(db_session)
    log(db_session, other, "auth.password_changed", changed + timedelta(days=2))
    assert updated_at(api) == changed
