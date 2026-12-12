"""Run Now, the split engine and split history (FR-18 to FR-20) over HTTP."""

from datetime import timedelta
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from split_helpers import (
    activate,
    add_beneficiary,
    error,
    make_user,
    new_rule,
    new_wallet,
    pay_salary,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.ledger.models import LedgerAccount
from app.modules.salary_account.models import SalaryAccount, SalaryPayment
from app.modules.splits import engine, service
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


def salary_balance(db_session: Session, user: User) -> int:
    db_session.expire_all()
    account = db_session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    assert account is not None and account.ledger_account_id is not None
    ledger = db_session.get(LedgerAccount, account.ledger_account_id)
    assert ledger is not None
    return ledger.balance_minor


def setup_rules(api: TestClient, db_session: Session, user: User) -> dict[str, dict]:  # type: ignore[type-arg]
    """12.5% to Savings, ₦900,000 to Rent (too big), ₦50,000 to Mum (bank), ₦100,000 to Trip."""
    savings = new_wallet(api, "Savings")
    rent = new_wallet(api, "Rent")
    trip = new_wallet(api, "Trip")
    mum = add_beneficiary(db_session, user.id)
    rules = {
        "savings": new_rule(
            api, savings["id"], name="Savings", method="percentage", value=1250, priority=1
        ),
        "rent": new_rule(
            api, rent["id"], name="Rent", method="fixed", value=900_000_00, priority=2
        ),
        "mum": new_rule(
            api,
            str(mum.id),
            name="Mum",
            destination_type="beneficiary",
            value=50_000_00,
            priority=3,
        ),
        "trip": new_rule(
            api, trip["id"], name="Trip", method="fixed", value=100_000_00, priority=4
        ),
    }
    for rule in rules.values():
        activate(api, rule["id"])
    return {"wallets": {"savings": savings, "rent": rent, "trip": trip}, **rules}  # type: ignore[dict-item]


def run(api: TestClient, token: str, key: str = "key-1"):  # type: ignore[no-untyped-def]
    return api.post(
        "/api/v1/splits/run-now", json={"preview_token": token}, headers={"Idempotency-Key": key}
    )


def test_overview_says_why_run_now_is_unavailable(
    api: TestClient, db_session: Session, user: User
) -> None:
    overview = api.get("/api/v1/splits/overview").json()
    assert overview["unallocated_minor"] == 0
    assert overview["run_now"] == {
        "allowed": False,
        "reason_code": "NO_UNALLOCATED_FUNDS",
        "message": "No new salary to split",
    }
    assert overview["last_execution"] is None
    assert overview["next_expected_split_date"]

    pay_salary(db_session, user.id, 850_000_00)
    assert api.get("/api/v1/splits/overview").json()["run_now"]["reason_code"] == "NO_ACTIVE_RULES"
    # The preview still shows the salary; running it would answer NO_ACTIVE_RULES.
    assert api.get("/api/v1/splits/run-now/preview").json()["allocations"] == []

    activate(api, new_rule(api, new_wallet(api)["id"])["id"])
    overview = api.get("/api/v1/splits/overview").json()
    assert overview["run_now"]["allowed"] is True
    assert (overview["unallocated_minor"], overview["unallocated_payment_count"]) == (850_000_00, 1)


def test_preview_runs_rules_in_order_and_skips_what_cant_run(
    api: TestClient, db_session: Session, user: User
) -> None:
    setup_rules(api, db_session, user)
    pay_salary(db_session, user.id, 850_000_00)
    preview = api.get("/api/v1/splits/run-now/preview").json()
    assert (preview["base_minor"], preview["available_minor"]) == (850_000_00, 850_000_00)
    outcomes = [
        (a["rule_name"], a["requested_minor"], a["expected_outcome"], a["reason_code"])
        for a in preview["allocations"]
    ]
    assert outcomes == [
        ("Savings", 106_250_00, "allocate", None),
        ("Rent", 900_000_00, "skip", "INSUFFICIENT_FUNDS"),
        ("Mum", 50_000_00, "skip", "TRANSFERS_UNAVAILABLE"),
        ("Trip", 100_000_00, "allocate", None),
    ]
    assert preview["expected_allocated_minor"] == 206_250_00
    assert preview["expected_remaining_minor"] == 643_750_00
    assert preview["preview_token"] and preview["expires_at"]


def test_run_now_moves_money_once_per_key(api: TestClient, db_session: Session, user: User) -> None:
    setup = setup_rules(api, db_session, user)
    payment = pay_salary(db_session, user.id, 850_000_00)
    token = api.get("/api/v1/splits/run-now/preview").json()["preview_token"]

    assert (
        error(api.post("/api/v1/splits/run-now", json={"preview_token": token}))["code"]
        == "IDEMPOTENCY_KEY_REQUIRED"
    )
    response = run(api, token)
    assert response.status_code == 200, response.text
    execution = response.json()
    assert execution["status"] == "successful"
    assert execution["trigger"] == "manual"
    assert (execution["allocated_wallets_minor"], execution["remaining_minor"]) == (
        206_250_00,
        643_750_00,
    )
    assert [a["status"] for a in execution["allocations"]] == [
        "successful",
        "skipped",
        "skipped",
        "successful",
    ]
    assert execution["allocations"][0]["transaction"]["status"] == "successful"
    assert execution["allocations"][1]["transaction"] is None
    assert [p["id"] for p in execution["source_payments"]] == [str(payment.id)]

    wallets = setup["wallets"]
    assert (
        api.get(f"/api/v1/wallets/{wallets['savings']['id']}").json()["available_balance_minor"]
        == 106_250_00
    )
    assert (
        api.get(f"/api/v1/wallets/{wallets['trip']['id']}").json()["available_balance_minor"]
        == 100_000_00
    )
    assert salary_balance(db_session, user) == 643_750_00
    history = api.get("/api/v1/transactions", params={"wallet_id": wallets["savings"]["id"]})
    [allocation] = history.json()["items"]
    assert (allocation["type"], allocation["amount_minor"]) == ("wallet_allocation", 106_250_00)

    # The same key again returns the same split and moves nothing.
    replay = run(api, token)
    assert replay.json()["id"] == execution["id"]
    assert salary_balance(db_session, user) == 643_750_00
    # A new key can't split the same salary twice.
    assert error(run(api, token, "key-2"))["code"] == "FUNDS_ALREADY_ALLOCATED"
    assert error(api.get("/api/v1/splits/run-now/preview"))["code"] == "NO_UNALLOCATED_FUNDS"
    db_session.expire_all()
    assert db_session.get(SalaryPayment, payment.id).split_status == "split"  # type: ignore[union-attr]


def test_a_changed_rule_makes_the_preview_stale(
    api: TestClient, db_session: Session, user: User
) -> None:
    rule = new_rule(api, new_wallet(api)["id"])
    activate(api, rule["id"])
    pay_salary(db_session, user.id, 500_000_00)
    token = api.get("/api/v1/splits/run-now/preview").json()["preview_token"]
    api.patch(f"/api/v1/split-rules/{rule['id']}", json={"value": 200_000_00})
    assert error(run(api, token))["code"] == "PREVIEW_STALE"
    assert salary_balance(db_session, user) == 500_000_00


def test_expired_and_forged_previews_are_refused(
    api: TestClient, db_session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    activate(api, new_rule(api, new_wallet(api)["id"])["id"])
    pay_salary(db_session, user.id, 500_000_00)
    token = api.get("/api/v1/splits/run-now/preview").json()["preview_token"]
    assert error(run(api, token[:-2] + "xx"))["code"] == "INVALID_PREVIEW"
    later = engine.now() + timedelta(hours=1)
    monkeypatch.setattr(engine, "now", lambda: later)
    assert error(run(api, token))["code"] == "PREVIEW_EXPIRED"


def test_run_now_is_restricted_before_kyc(client: TestClient, db_session: Session) -> None:
    pending = make_user(db_session, approved=False)
    token, _ = create_access_token(pending.id, pending.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    response = client.get("/api/v1/splits/run-now/preview")
    assert response.status_code == 403
    assert error(response)["code"] == "ACTION_RESTRICTED"
    assert client.get("/api/v1/splits/overview").json()["run_now"]["allowed"] is False


def test_history_detail_and_rule_history(api: TestClient, db_session: Session, user: User) -> None:
    setup = setup_rules(api, db_session, user)
    pay_salary(db_session, user.id, 850_000_00)
    first = run(api, api.get("/api/v1/splits/run-now/preview").json()["preview_token"]).json()
    pay_salary(db_session, user.id, 850_000_00)
    second = run(
        api, api.get("/api/v1/splits/run-now/preview").json()["preview_token"], "key-2"
    ).json()

    page = api.get("/api/v1/splits/executions?limit=1").json()
    assert [e["id"] for e in page["items"]] == [second["id"]]
    assert page["next_cursor"]
    rest = api.get(f"/api/v1/splits/executions?limit=1&cursor={page['next_cursor']}").json()
    assert [e["id"] for e in rest["items"]] == [first["id"]] and rest["next_cursor"] is None
    assert api.get("/api/v1/splits/executions?status=failed").json()["items"] == []
    assert api.get("/api/v1/splits/overview").json()["last_execution"]["id"] == second["id"]

    history = api.get(f"/api/v1/split-rules/{setup['rent']['id']}/executions").json()["items"]
    assert [(h["execution_id"], h["status"], h["reason_code"]) for h in history] == [
        (second["id"], "skipped", "INSUFFICIENT_FUNDS"),
        (first["id"], "skipped", "INSUFFICIENT_FUNDS"),
    ]

    api.delete(f"/api/v1/split-rules/{setup['trip']['id']}")
    detail = api.get(f"/api/v1/splits/executions/{first['id']}").json()
    trip = next(a for a in detail["allocations"] if a["rule_name"] == "Trip")
    assert trip["rule_deleted"] is True
    assert trip["destination"]["name"] == "Trip"
    assert api.get(f"/api/v1/splits/executions/{UUID(int=1)}").status_code == 404


def test_a_confirmed_salary_splits_automatically(
    db_session: Session, user: User, api: TestClient
) -> None:
    activate(api, new_rule(api, new_wallet(api)["id"], value=100_000_00)["id"])
    pay_salary(db_session, user.id, 500_000_00)
    db_session.expire_all()
    execution = service.on_salary_confirmed(db_session, db_session.get(User, user.id))  # type: ignore[arg-type]
    db_session.commit()
    assert execution is not None and execution.trigger == "automatic"
    assert execution.allocated_wallets_minor == 100_000_00
    assert salary_balance(db_session, user) == 400_000_00
    # Nothing left to split: the next call does nothing.
    assert service.on_salary_confirmed(db_session, db_session.get(User, user.id)) is None  # type: ignore[arg-type]
