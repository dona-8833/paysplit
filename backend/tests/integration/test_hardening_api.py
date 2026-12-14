"""FR-26 to FR-28 backend: security activity, transaction trace, system status, unallocated
salary, status fields on destination activity, and request ids on unexpected errors."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from split_helpers import activate, add_beneficiary, make_user, new_rule, new_wallet, pay_salary
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1 import system
from app.core.config import get_settings
from app.core.security import create_access_token
from app.main import create_app
from app.modules.audit.models import AuditLog
from app.modules.audit.service import record
from app.modules.transactions.models import Transaction
from app.modules.transactions.service import new_transaction
from app.modules.users.models import User


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("LIMITS", "{}")
    system.clear_cache()


@pytest.fixture
def user(db_session: Session) -> User:
    return make_user(db_session)


def sign_in(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    return sign_in(client, user)


def split_once(api: TestClient) -> dict:  # type: ignore[type-arg]
    token = api.get("/api/v1/splits/run-now/preview").json()["preview_token"]
    response = api.post(
        "/api/v1/splits/run-now",
        json={"preview_token": token},
        headers={"Idempotency-Key": str(uuid4())},
    )
    assert response.status_code == 200, response.text
    return response.json()


# --- Security activity (FR-26) ---


def test_security_activity_lists_own_events_worded_and_masked(
    api: TestClient, db_session: Session, user: User
) -> None:
    other = make_user(db_session)
    record(db_session, "auth.login_succeeded", user.id, "102.89.34.7")
    record(db_session, "auth.login_failed", user.id, "2c0f:f4c0::1", {"reason": "bad_password"})
    record(db_session, "auth.login_failed", user.id, None, {"reason": "account_disabled"})
    record(db_session, "wallet.created", user.id, metadata={"wallet_id": "w"})  # not security
    record(db_session, "auth.login_succeeded", other.id, "1.2.3.4")  # someone else's
    db_session.commit()

    response = api.get("/api/v1/me/security-activity")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    items = response.json()["items"]
    assert [(i["label"], i["outcome"]) for i in items] == [
        ("Sign-in blocked", "denied"),
        ("Sign-in with a wrong password", "failed"),
        ("Signed in", "success"),
    ]
    assert [i["ip_masked"] for i in items] == [None, "2c0f:f4c0:…", "102.89.*.*"]
    assert "metadata" not in items[0] and "1.2.3.4" not in response.text


def test_security_activity_pages_with_a_cursor(
    api: TestClient, db_session: Session, user: User
) -> None:
    base = datetime.now(UTC)
    for minutes in range(5):
        db_session.add(
            AuditLog(
                actor_type="user",
                action="auth.login_succeeded",
                target_type="user",
                target_id=user.id,
                metadata_json={},
                created_at=base - timedelta(minutes=minutes),
            )
        )
    db_session.commit()

    first = api.get("/api/v1/me/security-activity", params={"limit": 3}).json()
    assert len(first["items"]) == 3 and first["next_cursor"]
    second = api.get(
        "/api/v1/me/security-activity", params={"limit": 3, "cursor": first["next_cursor"]}
    ).json()
    assert len(second["items"]) == 2 and second["next_cursor"] is None
    seen = [i["id"] for i in first["items"] + second["items"]]
    assert len(set(seen)) == 5
    bad = api.get("/api/v1/me/security-activity", params={"cursor": "%%%"})
    assert bad.status_code == 422


def test_security_activity_needs_a_session(client: TestClient) -> None:
    assert client.get("/api/v1/me/security-activity").status_code == 401


# --- Trace (FR-27) ---


def test_trace_follows_salary_split_rule_and_ledger(
    api: TestClient, db_session: Session, user: User
) -> None:
    wallet = new_wallet(api, "Rent")
    rule = new_rule(api, wallet["id"], name="Rent share", value=100_000_00)
    activate(api, rule["id"])
    payment = pay_salary(db_session, user.id, 500_000_00)
    execution = split_once(api)
    allocation = db_session.scalar(
        select(Transaction).where(
            Transaction.user_id == user.id, Transaction.type == "wallet_allocation"
        )
    )
    assert allocation is not None
    assert api.delete(f"/api/v1/split-rules/{rule['id']}").status_code in (200, 204)

    trace = api.get(f"/api/v1/transactions/{allocation.id}/trace").json()
    assert trace["transaction"]["reference"] == allocation.reference
    assert [p["id"] for p in trace["salary_payments"]] == [str(payment.id)]
    assert trace["execution"]["reference"] == execution["reference"]
    assert trace["execution"]["trigger"] == "manual"
    assert trace["allocation"]["actual_minor"] == 100_000_00
    assert trace["rule"] == {
        "id": None,
        "name": "Rent share",
        "version": None,
        "method": "fixed",
        "value": 100_000_00,
        "priority": 1,
        "deleted": True,
    }
    assert trace["payout"] is None
    assert trace["ledger"] == [
        {
            "journal_kind": "split",
            "label": "Split from salary",
            "posted_at": trace["ledger"][0]["posted_at"],
            "amount_minor": 100_000_00,
            "from_label": "your salary account",
            "to_label": "your Rent wallet",
        }
    ]
    assert trace["executions_fed"] == [] and trace["related_transaction"] is None


def test_trace_of_a_salary_credit_lists_the_splits_it_fed(
    api: TestClient, db_session: Session, user: User
) -> None:
    wallet = new_wallet(api, "Rent")
    activate(api, new_rule(api, wallet["id"])["id"])
    payment = pay_salary(db_session, user.id, 500_000_00)
    execution = split_once(api)
    credit = new_transaction(
        db_session,
        user_id=user.id,
        type="salary_credit",
        status="successful",
        direction="in",
        description="Salary",
        amount_minor=500_000_00,
        salary_payment_id=payment.id,
    )
    db_session.commit()

    trace = api.get(f"/api/v1/transactions/{credit.id}/trace").json()
    assert [p["reference"] for p in trace["salary_payments"]] == [payment.provider_reference]
    assert [e["reference"] for e in trace["executions_fed"]] == [execution["reference"]]
    assert trace["execution"] is None


def test_trace_of_a_bank_transfer_shows_attempts_and_reversal(
    api: TestClient, db_session: Session, user: User
) -> None:
    person = add_beneficiary(db_session, user.id)
    sent = new_transaction(
        db_session,
        user_id=user.id,
        type="beneficiary_transfer",
        status="failed",
        direction="out",
        description="Transfer to Mum",
        destination_type="beneficiary",
        destination_id=person.id,
        amount_minor=50_000_00,
        provider_reference="TRF_abc",
        completed_at=datetime.now(UTC),
    )
    reversal = new_transaction(
        db_session,
        user_id=user.id,
        type="transfer_reversal",
        status="successful",
        direction="in",
        description="Reversal",
        amount_minor=50_000_00,
    )
    sent.related_transaction_id = reversal.id
    db_session.commit()

    trace = api.get(f"/api/v1/transactions/{sent.id}/trace").json()
    assert trace["payout"]["reference"] == "TRF_abc"
    assert [a["label"] for a in trace["payout"]["attempts"]] == [
        "Sent to the bank",
        "The bank turned it down",
    ]
    assert trace["related_transaction"]["id"] == str(reversal.id)


def test_trace_is_owner_only(api: TestClient, client: TestClient, db_session: Session) -> None:
    other = make_user(db_session)
    theirs = new_transaction(
        db_session,
        user_id=other.id,
        type="fee",
        status="successful",
        direction="out",
        description="Fee",
        amount_minor=100,
    )
    db_session.commit()
    response = api.get(f"/api/v1/transactions/{theirs.id}/trace")
    assert response.status_code == 404
    assert api.get(f"/api/v1/transactions/{uuid4()}/trace").status_code == 404


# --- System status (FR-28) ---


def stuck_transfers(db_session: Session, user_id: UUID, count: int, minutes: int) -> None:
    for _ in range(count):
        row = new_transaction(
            db_session,
            user_id=user_id,
            type="beneficiary_transfer",
            status="pending",
            direction="out",
            description="Transfer",
            amount_minor=1_000_00,
        )
        row.created_at = datetime.now(UTC) - timedelta(minutes=minutes)
    db_session.commit()


def test_system_status_is_ok_until_enough_transfers_are_stuck(
    api: TestClient, db_session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Recorded transfers waiting for payouts to be switched on are not a delay.
    stuck_transfers(db_session, user.id, 5, minutes=45)
    system.clear_cache()
    assert api.get("/api/v1/system/status").json()["payouts"]["state"] == "ok"
    db_session.query(Transaction).delete()
    db_session.commit()

    monkeypatch.setenv("PAYOUTS_MODE", "provider")
    system.clear_cache()
    status = api.get("/api/v1/system/status").json()
    assert status == {"payouts": {"state": "ok", "message": None, "since": None}}

    stuck_transfers(db_session, user.id, 2, minutes=45)
    stuck_transfers(db_session, user.id, 5, minutes=5)  # recent: not stuck yet
    system.clear_cache()
    assert api.get("/api/v1/system/status").json()["payouts"]["state"] == "ok"

    stuck_transfers(db_session, user.id, 1, minutes=45)
    assert api.get("/api/v1/system/status").json()["payouts"]["state"] == "ok"  # cached
    system.clear_cache()
    payouts = api.get("/api/v1/system/status").json()["payouts"]
    assert payouts["state"] == "delayed"
    assert payouts["since"] is not None
    assert "paystack" not in payouts["message"].lower()


def test_system_status_override_and_auth(
    client: TestClient, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert client.get("/api/v1/system/status").status_code == 401
    monkeypatch.setenv("PAYOUTS_STATUS_OVERRIDE", "delayed")
    monkeypatch.setenv("PAYOUTS_STATUS_MESSAGE", "Bank transfers are slow today.")
    payouts = sign_in(client, user).get("/api/v1/system/status").json()["payouts"]
    assert payouts == {
        "state": "delayed",
        "message": "Bank transfers are slow today.",
        "since": None,
    }


# --- Unallocated salary in the splits overview ---


def test_overview_explains_each_unsplit_payment(
    api: TestClient, db_session: Session, user: User
) -> None:
    pay_salary(db_session, user.id, 300_000_00)
    waiting = api.get("/api/v1/splits/overview").json()["unallocated_payments"]
    assert [p["reason_code"] for p in waiting] == ["NO_ACTIVE_RULES"]

    wallet = new_wallet(api, "Rent")
    activate(api, new_rule(api, wallet["id"])["id"])
    waiting = api.get("/api/v1/splits/overview").json()["unallocated_payments"]
    assert [p["reason_code"] for p in waiting] == ["AWAITING_SPLIT"]

    split_once(api)
    second = pay_salary(db_session, user.id, 150_000_00)
    overview = api.get("/api/v1/splits/overview").json()
    assert overview["unallocated_payment_count"] == 1
    [item] = overview["unallocated_payments"]
    assert item["id"] == str(second.id)
    assert item["reason_code"] == "CYCLE_ALREADY_SPLIT"
    assert item["amount_minor"] == 150_000_00
    assert "already split" in item["message"]


# --- Destination activity and unexpected errors ---


def test_wallet_history_carries_display_status(
    api: TestClient, db_session: Session, user: User
) -> None:
    wallet = new_wallet(api, "Rent")
    activate(api, new_rule(api, wallet["id"])["id"])
    pay_salary(db_session, user.id, 300_000_00)
    split_once(api)
    history = api.get("/api/v1/transactions", params={"wallet_id": wallet["id"]})
    [entry] = history.json()["items"]
    assert (entry["display_status"], entry["is_uncertain"]) == ("successful", False)
    allocation = db_session.scalar(
        select(Transaction).where(
            Transaction.user_id == user.id, Transaction.type == "wallet_allocation"
        )
    )
    assert allocation is not None
    assert entry["id"] == str(allocation.id)
    assert api.get(f"/api/v1/transactions/{entry['id']}").status_code == 200


def test_unexpected_errors_return_a_request_id_and_no_detail(
    database: object, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = create_app()

    def broken() -> None:
        raise RuntimeError("secret internals")

    app.add_api_route("/api/v1/__test__/broken", broken, methods=["GET"])
    origin = get_settings().cors_origins[0]
    response = TestClient(app, raise_server_exceptions=False).get(
        "/api/v1/__test__/broken", headers={"Origin": origin, "X-Request-ID": "req-42"}
    )
    assert response.status_code == 500
    body = response.json()["error"]
    assert body["code"] == "INTERNAL_ERROR"
    assert body["details"] == {"request_id": "req-42"}
    assert "secret" not in response.text
    assert response.headers["X-Request-ID"] == "req-42"
    assert response.headers["access-control-allow-origin"] == origin
    assert "X-Request-ID" in response.headers["access-control-expose-headers"]

    odd = TestClient(app, raise_server_exceptions=False).get(
        "/api/v1/__test__/broken", headers={"X-Request-ID": "bad id\x7f"}
    )
    assert odd.json()["error"]["details"]["request_id"] != "bad id\x7f"
