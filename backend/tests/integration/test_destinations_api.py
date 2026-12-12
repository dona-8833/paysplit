"""Wallets, move to salary account, banks and beneficiaries (FR-09 to FR-13) over HTTP."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.beneficiaries import lookup
from app.modules.kyc.models import KycVerification
from app.modules.ledger.models import LedgerAccount
from app.modules.ledger.service import create_account, post_journal
from app.modules.salary_account.models import SalaryAccount
from app.modules.users.models import User
from app.modules.wallets.models import Wallet


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    # Independent of a local .env.
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("WALLET_TO_SALARY_ENABLED", "true")
    monkeypatch.setenv("LIMITS", "{}")


@pytest.fixture
def user(db_session: Session) -> User:
    now = datetime.now(UTC)
    row = User(
        email=f"{uuid4()}@example.com",
        password_hash="x",
        first_name="Ada",
        last_name="Obi",
        country_code="NG",
        phone_e164="+2348034567890",
        expected_salary_day=25,
        email_verified_at=now,
        kyc_status="approved",
    )
    db_session.add(row)
    db_session.flush()
    db_session.add(
        KycVerification(
            user_id=row.id,
            provider="fake",
            country_code="NG",
            workflow_id="test-workflow",
            method="document",
            overall_status="approved",
            identity_status="passed",
            liveness_status="passed",
        )
    )
    db_session.add(
        SalaryAccount(
            user_id=row.id,
            provider="fake",
            account_number="9012345678",
            account_name="Ada Obi",
            bank_name="PaySplit Bank",
            status="active",
            provisioned_at=now,
        )
    )
    db_session.commit()
    return row


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def error(response) -> dict:  # type: ignore[no-untyped-def,type-arg]
    return response.json()["error"]


def fund(db_session: Session, wallet_id: str, amount: int) -> None:
    db_session.expire_all()
    wallet = db_session.get(Wallet, UUID(wallet_id))
    assert wallet is not None
    target = db_session.get(LedgerAccount, wallet.ledger_account_id)
    assert target is not None
    source = create_account(db_session, f"test-income:{uuid4()}", "salary")
    source.balance_minor = amount
    post_journal(
        db_session, "split", f"fund:{uuid4()}", [(source, "D", amount), (target, "C", amount)]
    )
    db_session.commit()


def new_wallet(api: TestClient, name: str = "Rent", **extra: object) -> dict:  # type: ignore[type-arg]
    response = api.post("/api/v1/wallets", json={"name": name, "category": "rent", **extra})
    assert response.status_code == 201, response.text
    return response.json()


# Wallets


def test_wallet_create_returns_detail_with_totals(api: TestClient) -> None:
    wallet = new_wallet(api, target_amount_minor=50_000_00)
    assert wallet["available_balance_minor"] == 0
    assert wallet["total_allocated_minor"] == 0
    assert wallet["total_moved_to_salary_minor"] == 0
    assert wallet["linked_rule"] is None
    assert wallet["can_move_to_salary"]["allowed"] is False
    assert wallet["can_move_to_salary"]["reason_code"] == "INSUFFICIENT_FUNDS"
    assert [w["id"] for w in api.get("/api/v1/wallets").json()] == [wallet["id"]]


def test_wallet_names_are_unique_per_user(api: TestClient) -> None:
    new_wallet(api, "Rent")
    response = api.post("/api/v1/wallets", json={"name": "rent", "category": "rent"})
    assert response.status_code == 409
    assert error(response)["code"] == "WALLET_NAME_TAKEN"


def test_wallet_patch_renames_and_clears_target(api: TestClient) -> None:
    wallet = new_wallet(api, target_amount_minor=10_000)
    response = api.patch(
        f"/api/v1/wallets/{wallet['id']}", json={"name": "House", "target_amount_minor": None}
    )
    assert response.status_code == 200
    assert response.json()["name"] == "House"
    assert response.json()["target_amount_minor"] is None


def test_wallet_with_money_cannot_be_deleted(api: TestClient, db_session: Session) -> None:
    wallet = new_wallet(api)
    fund(db_session, wallet["id"], 5_000)
    response = api.delete(f"/api/v1/wallets/{wallet['id']}")
    assert response.status_code == 409
    assert error(response)["code"] == "WALLET_NOT_EMPTY"
    assert error(response)["details"]["available_balance_minor"] == 5_000


def test_empty_wallet_is_archived(api: TestClient) -> None:
    wallet = new_wallet(api)
    assert api.delete(f"/api/v1/wallets/{wallet['id']}").status_code == 204
    assert api.get("/api/v1/wallets").json() == []
    assert api.delete(f"/api/v1/wallets/{wallet['id']}").status_code == 204


def test_other_users_wallet_is_not_found(api: TestClient, db_session: Session) -> None:
    response = api.get(f"/api/v1/wallets/{uuid4()}")
    assert response.status_code == 404


def test_move_to_salary_quote_and_move(api: TestClient, db_session: Session) -> None:
    wallet = new_wallet(api)
    fund(db_session, wallet["id"], 20_000)

    quote = api.get(
        f"/api/v1/wallets/{wallet['id']}/move-to-salary/quote", params={"amount_minor": 5_000}
    ).json()
    assert quote["allowed"] is True
    assert quote["fee_minor"] == 0
    assert quote["total_debit_minor"] == 5_000
    assert quote["destination"]["account_number_masked"].endswith("5678")

    url = f"/api/v1/wallets/{wallet['id']}/move-to-salary"
    headers = {"Idempotency-Key": "move-1"}
    first = api.post(url, json={"amount_minor": 5_000}, headers=headers)
    assert first.status_code == 200, first.text
    assert first.json()["wallet_balance_minor"] == 15_000
    assert first.json()["salary_balance_minor"] == 5_000

    again = api.post(url, json={"amount_minor": 5_000}, headers=headers)
    assert again.json()["transaction"]["id"] == first.json()["transaction"]["id"]
    assert again.json()["wallet_balance_minor"] == 15_000

    reused = api.post(url, json={"amount_minor": 1_000}, headers=headers)
    assert error(reused)["code"] == "IDEMPOTENCY_KEY_REUSED"

    detail = api.get(f"/api/v1/wallets/{wallet['id']}").json()
    assert detail["total_allocated_minor"] == 20_000
    assert detail["total_moved_to_salary_minor"] == 5_000

    history = api.get("/api/v1/transactions", params={"wallet_id": wallet["id"]}).json()
    moves = [i for i in history["items"] if i["type"] == "wallet_to_salary"]
    assert [i["amount_minor"] for i in moves] == [5_000]

    # One notification for the move (the retry with the same key adds none).
    inbox = api.get("/api/v1/me/notifications/inbox").json()["items"]
    moved = [n for n in inbox if n["type"] == "wallet_move"]
    assert len(moved) == 1
    assert moved[0]["message"] == (
        f"₦50 moved from your {wallet['name']} wallet to your salary account."
    )
    assert moved[0]["link"] == f"/transactions/{moves[0]['id']}"


def test_move_needs_idempotency_key_and_funds(api: TestClient, db_session: Session) -> None:
    wallet = new_wallet(api)
    url = f"/api/v1/wallets/{wallet['id']}/move-to-salary"
    assert api.post(url, json={"amount_minor": 100}).status_code == 400
    response = api.post(url, json={"amount_minor": 100}, headers={"Idempotency-Key": "k"})
    assert response.status_code == 409
    assert error(response)["code"] == "INSUFFICIENT_FUNDS"


def test_move_is_unavailable_when_feature_is_off(
    api: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    wallet = new_wallet(api)
    monkeypatch.setenv("WALLET_TO_SALARY_ENABLED", "false")
    response = api.post(
        f"/api/v1/wallets/{wallet['id']}/move-to-salary",
        json={"amount_minor": 100},
        headers={"Idempotency-Key": "k"},
    )
    assert response.status_code == 404
    assert error(response)["code"] == "FEATURE_UNAVAILABLE"
    detail = api.get(f"/api/v1/wallets/{wallet['id']}").json()
    assert detail["can_move_to_salary"]["reason_code"] == "FEATURE_UNAVAILABLE"


# Banks and beneficiaries


def test_banks_are_served_at_the_top_level(api: TestClient) -> None:
    banks = api.get("/api/v1/banks").json()
    assert {"code": "058", "name": "GTBank"} in banks


def resolve(api: TestClient, number: str = "0123456789", bank: str = "058") -> dict:  # type: ignore[type-arg]
    response = api.post(
        "/api/v1/beneficiaries/resolve", json={"bank_code": bank, "account_number": number}
    )
    assert response.status_code == 200, response.text
    return response.json()


def create(api: TestClient, **body: object):  # type: ignore[no-untyped-def]
    payload = {"name": "Mum", "category": "family", "bank_code": "058"}
    payload.update({"account_number": "0123456789", **body})  # type: ignore[dict-item]
    return api.post("/api/v1/beneficiaries", json=payload)


def test_resolve_then_create_saves_a_verified_beneficiary(api: TestClient) -> None:
    looked_up = resolve(api)
    assert looked_up["account_name"] == "Test Account"
    response = create(api, lookup_token=looked_up["lookup_token"])
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["verified"] is True
    assert body["bank_name"] == "GTBank"
    assert body["account_number_masked"] == "******6789"
    assert body["linked_rule"] is None
    assert api.get(f"/api/v1/beneficiaries/{body['id']}").json()["bank_code"] == "058"


def test_create_without_lookup_is_refused_where_names_can_be_checked(api: TestClient) -> None:
    response = create(api)
    assert response.status_code == 422
    assert error(response)["code"] == "LOOKUP_REQUIRED"


def test_bank_without_name_check_saves_unverified(api: TestClient) -> None:
    looked_up = resolve(api, bank="999")
    assert looked_up["account_name"] is None
    assert looked_up["lookup_supported"] is False
    assert looked_up["lookup_token"] is None
    response = create(api, bank_code="999")
    assert response.status_code == 201
    assert response.json()["verified"] is False


def test_lookup_token_must_match_the_account(api: TestClient) -> None:
    token = resolve(api, number="0123456789")["lookup_token"]
    response = create(api, account_number="1111111111", lookup_token=token)
    assert error(response)["code"] == "LOOKUP_MISMATCH"


def test_forged_lookup_token_is_refused(api: TestClient, user: User) -> None:
    token = resolve(api)["lookup_token"]
    payload, signature = token.split(".")
    forged = f"{payload[:-2]}AA.{signature}"
    assert error(create(api, lookup_token=forged))["code"] == "LOOKUP_MISMATCH"


def test_expired_lookup_token_is_refused(api: TestClient, user: User) -> None:
    token, _ = lookup.issue(
        user.id, "058", "0123456789", "Test Account", datetime.now(UTC) - timedelta(hours=1)
    )
    assert error(create(api, lookup_token=token))["code"] == "LOOKUP_EXPIRED"


def test_another_users_lookup_token_is_refused(api: TestClient) -> None:
    token, _ = lookup.issue(uuid4(), "058", "0123456789", "Test Account")
    assert error(create(api, lookup_token=token))["code"] == "LOOKUP_MISMATCH"


def test_resolve_errors(api: TestClient) -> None:
    unknown = api.post(
        "/api/v1/beneficiaries/resolve", json={"bank_code": "123", "account_number": "0123456789"}
    )
    assert error(unknown)["code"] == "BANK_UNSUPPORTED"
    missing = api.post(
        "/api/v1/beneficiaries/resolve", json={"bank_code": "058", "account_number": "0000000000"}
    )
    assert error(missing)["code"] == "ACCOUNT_NOT_FOUND"


def test_duplicate_beneficiary_names_the_existing_one(api: TestClient) -> None:
    first = create(api, lookup_token=resolve(api)["lookup_token"]).json()
    response = create(api, lookup_token=resolve(api)["lookup_token"])
    assert response.status_code == 409
    assert error(response)["code"] == "BENEFICIARY_EXISTS"
    assert error(response)["details"]["existing_id"] == first["id"]


def test_patch_beneficiary_and_change_account(api: TestClient) -> None:
    row = create(api, lookup_token=resolve(api)["lookup_token"]).json()
    url = f"/api/v1/beneficiaries/{row['id']}"

    renamed = api.patch(url, json={"name": "Mother", "narration": "Upkeep"})
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Mother"
    assert renamed.json()["details"] == {"rule_affected": False}

    unconfirmed = api.patch(url, json={"account_number": "2222222222"})
    assert error(unconfirmed)["code"] == "LOOKUP_REQUIRED"

    token = resolve(api, number="2222222222")["lookup_token"]
    moved = api.patch(url, json={"account_number": "2222222222", "lookup_token": token})
    assert moved.status_code == 200, moved.text
    assert moved.json()["account_number_masked"] == "******2222"


def test_reveal_account_number_is_not_cached(api: TestClient, db_session: Session) -> None:
    row = create(api, lookup_token=resolve(api)["lookup_token"]).json()
    response = api.get(f"/api/v1/beneficiaries/{row['id']}/account-number")
    assert response.json() == {"account_number": "0123456789"}
    assert response.headers["cache-control"] == "no-store"


def test_delete_beneficiary(api: TestClient) -> None:
    row = create(api, lookup_token=resolve(api)["lookup_token"]).json()
    url = f"/api/v1/beneficiaries/{row['id']}"
    assert api.delete(url).status_code == 204
    assert api.get("/api/v1/beneficiaries").json() == []
    # The same account can be saved again once the old one is removed.
    assert create(api, lookup_token=resolve(api)["lookup_token"]).status_code == 201


def test_beneficiary_stored_encrypted(api: TestClient, db_session: Session) -> None:
    from app.modules.beneficiaries.models import Beneficiary

    create(api, lookup_token=resolve(api)["lookup_token"])
    stored = db_session.scalar(select(Beneficiary))
    assert stored is not None
    assert b"0123456789" not in stored.account_number_enc
