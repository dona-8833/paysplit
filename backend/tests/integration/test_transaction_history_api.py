"""GET /transactions: numbered pages and the total for "Showing 10 of 2,045"."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from split_helpers import make_user
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.transactions.service import new_transaction
from app.modules.users.models import User

HISTORY = "/api/v1/transactions"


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


def seed(db_session: Session, user: User, count: int, type: str = "wallet_allocation") -> None:
    """`count` transactions, one minute apart, newest last."""
    start = datetime.now(UTC) - timedelta(hours=1)
    for index in range(count):
        new_transaction(
            db_session,
            user_id=user.id,
            type=type,
            status="successful",
            direction="internal" if type == "wallet_allocation" else "out",
            description=f"Move {index}",
            source_label="Salary account",
            destination_label="Rent",
            source_type="salary_account",
            destination_type="wallet" if type == "wallet_allocation" else "beneficiary",
            amount_minor=1_000_00 + index,
            created_at=start + timedelta(minutes=index),
        )
    db_session.commit()


def test_numbered_pages_and_total(api: TestClient, db_session: Session, user: User) -> None:
    seed(db_session, user, 25)

    first = api.get(HISTORY, params={"page": 1, "limit": 10}).json()
    third = api.get(HISTORY, params={"page": 3, "limit": 10}).json()

    assert first["total"] == 25
    assert [row["description"] for row in first["items"]][:2] == ["Move 24", "Move 23"]
    assert len(third["items"]) == 5
    assert third["items"][-1]["description"] == "Move 0"
    assert third["next_cursor"] is None


def test_the_total_follows_the_filters(api: TestClient, db_session: Session, user: User) -> None:
    seed(db_session, user, 4)
    seed(db_session, user, 3, type="beneficiary_transfer")

    body = api.get(HISTORY, params={"type": "beneficiary_transfer", "page": 1}).json()
    assert body["total"] == 3
    assert {row["type"] for row in body["items"]} == {"beneficiary_transfer"}
    # Cursor pages ("Load more") report the same total.
    assert api.get(HISTORY).json()["total"] == 7


def test_page_and_cursor_together_are_refused(
    api: TestClient, db_session: Session, user: User
) -> None:
    seed(db_session, user, 3)
    cursor = api.get(HISTORY, params={"limit": 1}).json()["next_cursor"]
    response = api.get(HISTORY, params={"page": 2, "cursor": cursor})
    assert response.status_code == 422
