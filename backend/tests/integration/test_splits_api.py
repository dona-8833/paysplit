"""Run Now, the split engine and split history (FR-18 to FR-20) over HTTP."""

from datetime import UTC, datetime, timedelta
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

from app.core.exceptions import AppError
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
    """12.5% to Savings, ₦500,000 to Rent, ₦50,000 to Mum (bank), ₦100,000 to Trip.

    From ₦850,000 the wallet rules take ₦706,250 and Mum's transfer ₦50,000.
    """
    savings = new_wallet(api, "Savings")
    rent = new_wallet(api, "Rent")
    trip = new_wallet(api, "Trip")
    mum = add_beneficiary(db_session, user.id)
    rules = {
        "savings": new_rule(
            api, savings["id"], name="Savings", method="percentage", value=1250, priority=1
        ),
        "rent": new_rule(
            api, rent["id"], name="Rent", method="fixed", value=500_000_00, priority=2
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
        "reason_code": "NO_ACTIVE_RULES",
        "message": "Activate a split rule first",
    }
    assert overview["last_execution"] is None
    assert overview["next_expected_split_date"]

    # A rule, but an empty salary account: there is nothing to split.
    activate(api, new_rule(api, new_wallet(api)["id"])["id"])
    overview = api.get("/api/v1/splits/overview").json()
    assert overview["run_now"] == {
        "allowed": False,
        "reason_code": "NO_UNALLOCATED_FUNDS",
        "message": "No money in your salary account to split",
    }
    assert (overview["salary_balance_minor"], overview["required_minor"]) == (0, 0)

    pay_salary(db_session, user.id, 850_000_00)
    overview = api.get("/api/v1/splits/overview").json()
    assert overview["run_now"]["allowed"] is True
    assert (overview["unallocated_minor"], overview["unallocated_payment_count"]) == (850_000_00, 1)
    assert overview["salary_balance_minor"] == 850_000_00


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
        ("Rent", 500_000_00, "allocate", None),
        ("Mum", 50_000_00, "transfer", None),
        ("Trip", 100_000_00, "allocate", None),
    ]
    assert (preview["required_minor"], preview["shortfall_minor"]) == (756_250_00, 0)
    assert preview["expected_allocated_minor"] == 756_250_00
    assert preview["expected_remaining_minor"] == 93_750_00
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
    # Every rule moved its money: Mum's transfer is booked as successful (no bank in ledger mode).
    assert execution["status"] == "successful"
    assert execution["salary_amount_minor"] == 850_000_00
    assert execution["trigger"] == "manual"
    assert (
        execution["allocated_wallets_minor"],
        execution["transferred_beneficiaries_minor"],
        execution["pending_minor"],
        execution["remaining_minor"],
    ) == (706_250_00, 50_000_00, 0, 93_750_00)
    assert [a["status"] for a in execution["allocations"]] == ["successful"] * 4
    assert execution["allocations"][0]["transaction"]["status"] == "successful"
    assert execution["allocations"][2]["transaction"]["status"] == "successful"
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
    assert salary_balance(db_session, user) == 93_750_00
    history = api.get("/api/v1/transactions", params={"wallet_id": wallets["savings"]["id"]})
    [allocation] = history.json()["items"]
    assert (allocation["type"], allocation["amount_minor"]) == ("wallet_allocation", 106_250_00)

    # The same key again returns the same split and moves nothing.
    replay = run(api, token)
    assert replay.json()["id"] == execution["id"]
    assert salary_balance(db_session, user) == 93_750_00
    # A new key can't split the same salary twice.
    assert error(run(api, token, "key-2"))["code"] == "FUNDS_ALREADY_ALLOCATED"
    # Run Now splits whatever the account holds: of the ₦93,750 left, only Mum's ₦50,000 fits.
    again = api.get("/api/v1/splits/run-now/preview").json()
    assert (again["source_payments"], again["available_minor"]) == ([], 93_750_00)
    assert again["expected_allocated_minor"] == 50_000_00
    assert run(api, again["preview_token"], "key-3").status_code == 200
    assert salary_balance(db_session, user) == 43_750_00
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

    history = api.get(f"/api/v1/split-rules/{setup['mum']['id']}/executions").json()["items"]
    assert [(h["execution_id"], h["status"], h["reason_code"]) for h in history] == [
        (second["id"], "successful", None),
        (first["id"], "successful", None),
    ]
    rent = api.get("/api/v1/split-rules", params={"status": "active"}).json()
    allocated = {r["name"]: r["allocated_this_month_minor"] for r in rent}
    assert allocated == {
        "Savings": 212_500_00,
        "Rent": 1_000_000_00,
        "Mum": 100_000_00,
        "Trip": 200_000_00,
    }

    api.delete(f"/api/v1/split-rules/{setup['trip']['id']}")
    detail = api.get(f"/api/v1/splits/executions/{first['id']}").json()
    trip = next(a for a in detail["allocations"] if a["rule_name"] == "Trip")
    assert trip["rule_deleted"] is True
    assert trip["destination"]["name"] == "Trip"
    assert api.get(f"/api/v1/splits/executions/{UUID(int=1)}").status_code == 404


def credit(db_session: Session, user: User, amount_minor: int, day: int) -> SalaryPayment:
    """A salary credit that landed at noon (Lagos) on `day` of December 2026."""
    payment = pay_salary(db_session, user.id, amount_minor)
    payment.confirmed_at = datetime(2026, 12, day, 11, tzinfo=UTC)
    db_session.commit()
    return payment


def auto_split(db_session: Session, user: User, payment: SalaryPayment):  # type: ignore[no-untyped-def]
    db_session.expire_all()
    found = db_session.get(User, user.id)
    payment = db_session.get(SalaryPayment, payment.id)  # type: ignore[assignment]
    assert found is not None and payment is not None
    execution = service.on_salary_confirmed(db_session, found, payment)
    db_session.commit()
    return execution, payment.auto_split_skipped_reason


def test_salary_on_or_after_salary_day_splits_automatically_once_a_month(
    db_session: Session, user: User, api: TestClient
) -> None:
    activate(api, new_rule(api, new_wallet(api)["id"], value=100_000_00)["id"])
    # Salary day is the 25th: money that lands earlier waits for Run Now.
    early = credit(db_session, user, 150_000_00, day=10)
    assert auto_split(db_session, user, early) == (None, "BEFORE_SALARY_DAY")
    waiting = api.get("/api/v1/splits/overview").json()["unallocated_payments"]
    assert [w["reason_code"] for w in waiting] == ["BEFORE_SALARY_DAY"]

    salary = credit(db_session, user, 500_000_00, day=25)
    execution, reason = auto_split(db_session, user, salary)
    assert execution is not None and execution.trigger == "automatic" and reason is None
    assert execution.allocated_wallets_minor == 100_000_00
    assert salary_balance(db_session, user) == 550_000_00

    # A second credit in the same month waits for Run Now.
    bonus = credit(db_session, user, 80_000_00, day=27)
    assert auto_split(db_session, user, bonus) == (None, "CYCLE_ALREADY_SPLIT")
    assert salary_balance(db_session, user) == 630_000_00


def test_a_run_now_split_does_not_stop_the_salary_splitting(
    db_session: Session, user: User, api: TestClient
) -> None:
    activate(api, new_rule(api, new_wallet(api)["id"], value=100_000_00)["id"])
    early = credit(db_session, user, 150_000_00, day=5)
    preview = api.get("/api/v1/splits/run-now/preview").json()
    assert run(api, preview["preview_token"]).status_code == 200
    assert salary_balance(db_session, user) == 50_000_00
    db_session.expire_all()
    assert db_session.get(SalaryPayment, early.id).split_status == "split"  # type: ignore[union-attr]

    execution, _ = auto_split(db_session, user, credit(db_session, user, 500_000_00, day=25))
    assert execution is not None and execution.trigger == "automatic"
    assert salary_balance(db_session, user) == 450_000_00


def test_run_now_splits_the_available_balance_not_only_new_salary(
    db_session: Session, user: User, api: TestClient
) -> None:
    """Run Now checks the salary account balance against what the rules ask for, whether or not
    any new salary came in (a remainder, money moved back from a wallet, any other credit)."""
    activate(api, new_rule(api, new_wallet(api)["id"], value=100_000_00)["id"])
    payment = pay_salary(db_session, user.id, 300_000_00)
    db_session.expire_all()
    db_session.get(SalaryPayment, payment.id).split_status = "split"  # type: ignore[union-attr]
    db_session.commit()

    overview = api.get("/api/v1/splits/overview").json()
    assert overview["salary_balance_minor"] == 300_000_00
    assert overview["run_now"]["allowed"] is True
    preview = api.get("/api/v1/splits/run-now/preview").json()
    assert (preview["source_payments"], preview["available_minor"]) == ([], 300_000_00)
    ran = run(api, preview["preview_token"])
    assert ran.status_code == 200, ran.text
    assert salary_balance(db_session, user) == 200_000_00

    # Not enough for the rule: nothing moves, and it says why.
    db_session.expire_all()
    account = db_session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    ledger = db_session.get(LedgerAccount, account.ledger_account_id)  # type: ignore[union-attr]
    ledger.balance_minor = 50_000_00  # type: ignore[union-attr]
    db_session.commit()
    overview = api.get("/api/v1/splits/overview").json()
    assert overview["run_now"]["reason_code"] == "INSUFFICIENT_FUNDS"
    preview = api.get("/api/v1/splits/run-now/preview").json()
    assert error(run(api, preview["preview_token"], "key-2"))["code"] == "INSUFFICIENT_FUNDS"


def test_percentages_are_of_the_confirmed_salary_not_the_stated_one(
    db_session: Session, user: User, api: TestClient
) -> None:
    """Rule 9.2: the salary the customer typed in (₦1,000,000) is never the base."""
    found = db_session.get(User, user.id)
    assert found is not None
    found.monthly_salary_minor = 1_000_000_00
    db_session.commit()
    activate(api, new_rule(api, new_wallet(api)["id"], method="percentage", value=1000)["id"])
    pay_salary(db_session, user.id, 300_000_00)

    preview = api.get("/api/v1/splits/run-now/preview").json()
    assert (preview["base_minor"], preview["required_minor"]) == (300_000_00, 30_000_00)
    ran = run(api, preview["preview_token"])
    assert ran.status_code == 200, ran.text
    body = ran.json()
    assert (body["salary_amount_minor"], body["allocated_wallets_minor"]) == (
        300_000_00,
        30_000_00,
    )
    assert (body["status"], body["remaining_minor"]) == ("successful", 270_000_00)
    assert salary_balance(db_session, user) == 270_000_00


def test_a_rule_that_does_not_fit_is_skipped_and_later_rules_still_run(
    db_session: Session, user: User, api: TestClient
) -> None:
    """Rule 9.2: ₦300,000 in; Rent ₦250,000 (1st) fits, Car ₦100,000 (2nd) doesn't and is skipped
    whole, Food ₦40,000 (3rd) still fits in what's left."""
    rent = new_rule(api, new_wallet(api, "Rent")["id"], name="Rent", value=250_000_00, priority=1)
    car = new_rule(api, new_wallet(api, "Car")["id"], name="Car", value=100_000_00, priority=2)
    food = new_rule(api, new_wallet(api, "Food")["id"], name="Food", value=40_000_00, priority=3)
    for rule in (rent, car, food):
        activate(api, rule["id"])
    pay_salary(db_session, user.id, 300_000_00)

    preview = api.get("/api/v1/splits/run-now/preview").json()
    assert [a["expected_outcome"] for a in preview["allocations"]] == [
        "allocate",
        "skip",
        "allocate",
    ]
    assert preview["shortfall_minor"] == 0
    body = run(api, preview["preview_token"]).json()
    rows = [
        (a["rule_name"], a["status"], a["actual_minor"], a["requested_minor"])
        for a in body["allocations"]
    ]
    assert rows == [
        ("Rent", "successful", 250_000_00, 250_000_00),
        ("Car", "skipped", 0, 100_000_00),
        ("Food", "successful", 40_000_00, 40_000_00),
    ]
    car_row = body["allocations"][1]
    assert (car_row["reason_code"], car_row["available_before_minor"]) == (
        "INSUFFICIENT_FUNDS",
        50_000_00,
    )
    assert (body["status"], body["remaining_minor"]) == ("partially_completed", 10_000_00)
    assert salary_balance(db_session, user) == 10_000_00


def test_the_engine_refuses_users_who_may_not_split(db_session: Session, api: TestClient) -> None:
    """Rule 9.5: the engine checks KYC itself, whoever calls it."""
    pending = make_user(db_session, approved=False)
    with pytest.raises(AppError) as refused:
        engine.execute(db_session, pending, trigger="automatic")
    assert refused.value.code == "ACTION_RESTRICTED"


def test_a_second_automatic_split_in_a_cycle_is_refused_by_the_database(
    db_session: Session, user: User, api: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 9.2: even if two deliveries race past the cycle check, only one split lands."""
    activate(api, new_rule(api, new_wallet(api)["id"], value=100_000_00)["id"])
    first = credit(db_session, user, 500_000_00, day=25)
    execution, _ = auto_split(db_session, user, first)
    assert execution is not None
    second = credit(db_session, user, 400_000_00, day=26)
    db_session.expire_all()
    found = db_session.get(User, user.id)
    payment = db_session.get(SalaryPayment, second.id)
    assert found is not None and payment is not None
    # Skip the cycle check, as a racing delivery would: the unique index still stops it.
    monkeypatch.setattr(service, "cycle_already_split", lambda *args: False)
    assert service.on_salary_confirmed(db_session, found, payment) is None
    assert payment.auto_split_skipped_reason == "CYCLE_ALREADY_SPLIT"
    db_session.commit()
    assert salary_balance(db_session, user) == 800_000_00


def test_a_salary_that_cannot_cover_the_rules_is_not_split(
    db_session: Session, user: User, api: TestClient
) -> None:
    activate(api, new_rule(api, new_wallet(api)["id"], value=600_000_00)["id"])
    salary = credit(db_session, user, 500_000_00, day=25)
    assert auto_split(db_session, user, salary) == (None, "INSUFFICIENT_FUNDS")
    assert salary_balance(db_session, user) == 500_000_00
