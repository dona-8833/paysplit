"""Destinations design fields: wallet accent colour, beneficiary total transferred."""

from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from split_helpers import make_user
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.transactions.service import new_transaction
from app.modules.users.models import User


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


def test_wallet_accent_colour_is_saved_changed_and_cleared(api: TestClient) -> None:
    created = api.post(
        "/api/v1/wallets", json={"name": "Trip", "category": "travel", "accent_color": "green"}
    )
    assert created.status_code == 201, created.text
    wallet = created.json()
    assert wallet["accent_color"] == "green"
    assert api.get("/api/v1/wallets").json()[0]["accent_color"] == "green"

    changed = api.patch(f"/api/v1/wallets/{wallet['id']}", json={"accent_color": "purple"})
    assert changed.json()["accent_color"] == "purple"
    # Other edits leave it alone; null goes back to the category's colour.
    assert (
        api.patch(f"/api/v1/wallets/{wallet['id']}", json={"name": "Trips"}).json()["accent_color"]
        == "purple"
    )
    assert (
        api.patch(f"/api/v1/wallets/{wallet['id']}", json={"accent_color": None}).json()[
            "accent_color"
        ]
        is None
    )


def test_wallet_accent_colour_must_be_one_of_the_choices(api: TestClient) -> None:
    response = api.post(
        "/api/v1/wallets", json={"name": "Trip", "category": "travel", "accent_color": "#ff0000"}
    )
    assert response.status_code == 422
    assert (
        api.post("/api/v1/wallets", json={"name": "Trip", "category": "travel"}).json()[
            "accent_color"
        ]
        is None
    )


def test_beneficiary_total_counts_only_confirmed_transfers(
    api: TestClient, db_session: Session, user: User
) -> None:
    looked_up = api.post(
        "/api/v1/beneficiaries/resolve", json={"bank_code": "058", "account_number": "0123456789"}
    ).json()
    created = api.post(
        "/api/v1/beneficiaries",
        json={
            "name": "Mum",
            "category": "family",
            "bank_code": "058",
            "account_number": "0123456789",
            "lookup_token": looked_up["lookup_token"],
        },
    ).json()
    assert created["total_transferred_minor"] == 0

    other = make_user(db_session)
    for owner, status, amount in [
        (user, "successful", 50_000_00),
        (user, "successful", 25_000_00),
        (user, "failed", 99_000_00),
        (user, "pending", 7_000_00),
        (other, "successful", 1_000_00),
    ]:
        new_transaction(
            db_session,
            user_id=owner.id,
            type="beneficiary_transfer",
            status=status,
            direction="out",
            description="Transfer to Mum",
            source_label="Salary account",
            destination_label="Mum",
            source_type="salary_account",
            destination_type="beneficiary",
            destination_id=UUID(created["id"]),
            amount_minor=amount,
        )
    db_session.commit()

    assert (
        api.get(f"/api/v1/beneficiaries/{created['id']}").json()["total_transferred_minor"]
        == 75_000_00
    )
