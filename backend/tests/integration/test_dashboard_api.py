"""GET /dashboard/summary (FR-21) over HTTP."""

from datetime import date, datetime, timedelta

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
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.transactions.dashboard import LAGOS, period_bounds, period_label
from app.modules.transactions.service import new_transaction
from app.modules.users.models import User

TODAY = datetime.now(LAGOS).date()
MONTH = TODAY.strftime("%Y-%m")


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


def summary(api: TestClient, **params: str) -> dict:  # type: ignore[type-arg]
    response = api.get("/api/v1/dashboard/summary", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def add_transfer(db_session: Session, user: User, status: str, amount: int) -> None:
    person = add_beneficiary(db_session, user.id)
    new_transaction(
        db_session,
        user_id=user.id,
        type="beneficiary_transfer",
        status=status,
        direction="out",
        description="Transfer to Mum",
        destination_type="beneficiary",
        destination_id=person.id,
        amount_minor=amount,
        fee_minor=10_00,
    )
    db_session.commit()


def add_salary_credit(db_session: Session, user: User, amount: int) -> None:
    new_transaction(
        db_session,
        user_id=user.id,
        type="salary_credit",
        status="successful",
        direction="in",
        description="Salary",
        amount_minor=amount,
    )
    db_session.commit()


def codes(body: dict) -> list[str]:  # type: ignore[type-arg]
    return [entry["code"] for entry in body["attention"]]


def test_a_new_account_has_zeros_and_says_what_to_do(api: TestClient) -> None:
    body = summary(api)
    assert body["period"]["key"] == "this_month"
    assert body["period"]["from"] == TODAY.replace(day=1).isoformat()
    assert body["period"]["timezone"] == "Africa/Lagos"
    assert body["salary_account"]["status"] == "active"
    assert body["balances"] == {
        "salary_account_minor": 0,
        "unallocated_salary_minor": 0,
        "wallets_total_minor": 0,
        "pending_outgoing_minor": 0,
    }
    assert body["period_totals"]["salary_received_minor"] == 0
    assert body["run_now"]["allowed"] is False
    assert body["run_now"]["reason_code"] == "NO_ACTIVE_RULES"
    assert body["last_execution"] is None and body["recent_splits"] == []
    assert len(body["monthly_flow"]) == 6 and body["monthly_flow"][-1]["month"] == MONTH
    assert "NO_ACTIVE_RULES" in codes(body)
    assert response_link(body, "NO_ACTIVE_RULES") == {"kind": "split_rules", "id": None}


def response_link(body: dict, code: str) -> dict:  # type: ignore[type-arg]
    return next(entry["link"] for entry in body["attention"] if entry["code"] == code)


def test_totals_count_successful_money_only(
    api: TestClient, db_session: Session, user: User
) -> None:
    add_salary_credit(db_session, user, 850_000_00)
    add_transfer(db_session, user, "successful", 100_000_00)
    add_transfer(db_session, user, "pending", 25_000_00)
    add_transfer(db_session, user, "failed", 5_000_00)

    body = summary(api)
    totals = body["period_totals"]
    assert totals["salary_received_minor"] == 850_000_00
    assert totals["salary_received_count"] == 1
    assert totals["transferred_to_beneficiaries_minor"] == 100_000_00
    assert totals["total_allocated_minor"] == 100_000_00
    assert totals["fees_charged_minor"] == 10_00
    # Worked out on the server, never in the dashboard: 850,000 - 0 in wallets - 100,000 sent.
    assert (totals["kept_in_wallets_minor"], totals["salary_remaining_minor"]) == (0, 750_000_00)
    # The pending transfer is on its way (with its fee), not in any success figure.
    assert body["balances"]["pending_outgoing_minor"] == 25_010_00
    failed = next(
        entry for entry in body["attention"] if entry["code"] == "FAILED_TRANSFERS_RECENT"
    )
    assert failed["count"] == 1 and failed["amount_minor"] == 5_000_00
    assert failed["link"] == {"kind": "failed_transfers", "id": None}
    flow = body["monthly_flow"][-1]
    assert flow == {
        "month": MONTH,
        "salary_received_minor": 850_000_00,
        "to_wallets_minor": 0,
        "to_beneficiaries_minor": 100_000_00,
    }
    assert [row["description"] for row in body["recent_transactions"]][:1] == ["Transfer to Mum"]


def test_unsplit_salary_and_a_real_split(api: TestClient, db_session: Session, user: User) -> None:
    pay_salary(db_session, user.id, 300_000_00)
    wallet = new_wallet(api)
    api.patch(f"/api/v1/wallets/{wallet['id']}", json={"target_amount_minor": 400_000_00})

    # Salary waiting, but no active rule yet.
    before = summary(api)
    assert before["balances"]["unallocated_salary_minor"] == 300_000_00
    assert before["run_now"]["allowed"] is False
    assert before["run_now"]["reason_code"] == "NO_ACTIVE_RULES"
    assert {"UNALLOCATED_SALARY", "NO_ACTIVE_RULES"} <= set(codes(before))

    activate(api, new_rule(api, wallet["id"])["id"])
    ready = summary(api)
    assert ready["run_now"] == {
        "allowed": True,
        "reason_code": None,
        "message": None,
        "unallocated_minor": 300_000_00,
    }
    assert response_link(ready, "UNALLOCATED_SALARY") == {"kind": "run_now", "id": None}

    preview = api.get("/api/v1/splits/run-now/preview").json()
    ran = api.post(
        "/api/v1/splits/run-now",
        json={"preview_token": preview["preview_token"]},
        headers={"Idempotency-Key": "dash-1"},
    )
    assert ran.status_code == 200, ran.text

    after = summary(api)
    assert after["last_execution"]["id"] == ran.json()["id"]
    assert after["recent_splits"][0]["id"] == ran.json()["id"]
    assert after["period_totals"]["allocated_to_wallets_minor"] == 100_000_00
    assert after["period_totals"]["kept_in_wallets_minor"] == 100_000_00
    assert after["balances"]["unallocated_salary_minor"] == 0
    assert after["balances"]["wallets_total_minor"] == 100_000_00
    assert after["wallets"][0]["progress_percent"] == 25.0
    # ₦200,000 stays in the salary account, but it was already split: Run Now only takes new
    # salary (business rule 9.4).
    assert after["run_now"]["allowed"] is False
    assert after["run_now"]["reason_code"] == "NO_UNALLOCATED_FUNDS"
    assert after["run_now"]["unallocated_minor"] == 0
    assert "UNALLOCATED_SALARY" not in codes(after)
    assert after["monthly_flow"][-1]["to_wallets_minor"] == 100_000_00


def test_last_month_has_its_own_totals(api: TestClient, db_session: Session, user: User) -> None:
    add_salary_credit(db_session, user, 850_000_00)
    body = summary(api, period="last_month")
    assert body["period"]["key"] == "last_month"
    assert body["period_totals"]["salary_received_minor"] == 0


def test_custom_periods_are_checked(api: TestClient) -> None:
    bad = [
        {"period": "custom"},
        {
            "period": "custom",
            "from": TODAY.isoformat(),
            "to": (TODAY - timedelta(days=1)).isoformat(),
        },
        {
            "period": "custom",
            "from": TODAY.isoformat(),
            "to": (TODAY + timedelta(days=1)).isoformat(),
        },
        {
            "period": "custom",
            "from": (TODAY - timedelta(days=400)).isoformat(),
            "to": TODAY.isoformat(),
        },
    ]
    for params in bad:
        response = api.get("/api/v1/dashboard/summary", params=params)
        assert response.status_code == 422, params
        assert error(response)["code"] == "VALIDATION_ERROR"
    start = (TODAY - timedelta(days=40)).isoformat()
    body = summary(api, period="custom", **{"from": start, "to": TODAY.isoformat()})
    assert body["period"]["from"] == start


def test_attention_for_an_account_that_isnt_ready(client: TestClient, db_session: Session) -> None:
    pending = make_user(db_session, approved=False)
    pending.expected_salary_day = None
    db_session.commit()
    token, _ = create_access_token(pending.id, pending.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    body = summary(client)
    assert body["balances"]["salary_account_minor"] is None
    assert codes(body)[0] == "SALARY_ACCOUNT_NOT_READY"
    assert "SALARY_DAY_NOT_SET" in codes(body)
    assert response_link(body, "SALARY_DAY_NOT_SET") == {"kind": "salary_schedule", "id": None}
    assert "NO_ACTIVE_RULES" not in codes(body)


def test_period_labels_and_bounds() -> None:
    assert period_label(date(2026, 12, 1), date(2026, 12, 31)) == "1–31 Dec 2026"
    assert period_label(date(2026, 11, 28), date(2026, 12, 3)) == "28 Nov – 3 Dec 2026"
    assert period_label(date(2025, 12, 28), date(2026, 1, 3)) == "28 Dec 2025 – 3 Jan 2026"
    assert period_label(date(2026, 12, 11), date(2026, 12, 11)) == "11 Dec 2026"
    today = date(2026, 1, 15)
    assert period_bounds("last_month", None, None, today) == (date(2025, 12, 1), date(2025, 12, 31))
    assert period_bounds("last_3_months", None, None, today) == (date(2025, 11, 1), today)
    assert period_bounds("year_to_date", None, None, today) == (date(2026, 1, 1), today)
