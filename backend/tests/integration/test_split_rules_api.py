"""Split rules (FR-14 to FR-17) over HTTP."""

from uuid import uuid4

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
from app.modules.users.models import User


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "fake")
    monkeypatch.setenv("LIMITS", "{}")


@pytest.fixture
def user(db_session: Session) -> User:
    return make_user(db_session)


def signed_in(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    return signed_in(client, user)


def step(api: TestClient, key: str) -> dict:  # type: ignore[type-arg]
    return next(s for s in api.get("/api/v1/me/onboarding").json()["steps"] if s["key"] == key)


def test_a_new_rule_is_a_draft_linked_to_its_wallet(api: TestClient) -> None:
    wallet = new_wallet(api)
    rule = new_rule(api, wallet["id"], method="percentage", value=1250)
    assert rule["status"] == "draft"
    assert rule["percentage_bp"] == 1250 and rule["fixed_amount_minor"] is None
    assert rule["destination"] == {
        "type": "wallet",
        "id": wallet["id"],
        "name": "Rent",
        "category": "rent",
        "masked_account": None,
        "archived": False,
        "bank_name": None,
    }
    assert rule["readiness"]["can_execute"] is False
    assert [r["code"] for r in rule["readiness"]["reasons"]] == ["RULE_DRAFT"]
    linked = api.get(f"/api/v1/wallets/{wallet['id']}").json()["linked_rule"]
    assert linked == {
        "id": rule["id"],
        "name": "Rent rule",
        "method": "percentage",
        "value": 1250,
        "priority": 1,
        "status": "draft",
    }
    assert step(api, "first_rule")["status"] == "action_required"


def test_activation_needs_confirmation_and_completes_onboarding(api: TestClient) -> None:
    rule = new_rule(api, new_wallet(api)["id"])
    response = api.post(f"/api/v1/split-rules/{rule['id']}/activate", json={})
    assert response.status_code == 422
    assert error(response)["code"] == "CONFIRMATION_REQUIRED"

    active = activate(api, rule["id"])
    assert active["status"] == "active" and active["activated_at"]
    assert active["readiness"] == {"can_execute": True, "reasons": []}
    assert step(api, "first_rule")["status"] == "complete"


def test_deleting_every_rule_keeps_onboarding_done(api: TestClient) -> None:
    # A draft alone doesn't count: only a rule that was activated.
    wallet_id = new_wallet(api)["id"]
    draft = new_rule(api, wallet_id)
    assert api.delete(f"/api/v1/split-rules/{draft['id']}").status_code == 204
    assert step(api, "first_rule")["status"] == "action_required"

    rule = new_rule(api, wallet_id)
    activate(api, rule["id"])
    assert api.delete(f"/api/v1/split-rules/{rule['id']}").status_code == 204
    assert api.get("/api/v1/split-rules").json() == []
    assert step(api, "first_rule")["status"] == "complete"


def test_activation_is_restricted_before_kyc_but_drafts_are_allowed(
    client: TestClient, db_session: Session
) -> None:
    api = signed_in(client, make_user(db_session, approved=False))
    rule = new_rule(api, new_wallet(api)["id"])
    response = api.post(f"/api/v1/split-rules/{rule['id']}/activate", json={"confirm": True})
    assert response.status_code == 403
    assert error(response)["code"] == "ACTION_RESTRICTED"
    assert error(response)["details"]["action"] == "activate_split_rule"
    reasons = [
        r["code"]
        for r in api.get(f"/api/v1/split-rules/{rule['id']}").json()["readiness"]["reasons"]
    ]
    assert reasons[0] == "RULE_DRAFT" and len(reasons) == 2


def test_values_are_validated_per_method(api: TestClient) -> None:
    wallet = new_wallet(api)
    base = {
        "name": "R",
        "destination_type": "wallet",
        "destination_id": wallet["id"],
        "priority": 1,
    }
    too_much = api.post(
        "/api/v1/split-rules", json={**base, "method": "percentage", "value": 10_001}
    )
    assert too_much.status_code == 422
    assert "value" in error(too_much)["fields"]
    bad_priority = api.post(
        "/api/v1/split-rules", json={**base, "method": "fixed", "value": 5, "priority": 11}
    )
    assert bad_priority.status_code == 422
    assert "priority" in error(bad_priority)["fields"]
    long_name = api.post(
        "/api/v1/split-rules", json={**base, "name": "x" * 61, "method": "fixed", "value": 5}
    )
    assert long_name.status_code == 422


def test_one_rule_per_destination_and_only_your_own(
    api: TestClient, client: TestClient, db_session: Session
) -> None:
    wallet = new_wallet(api)
    first = new_rule(api, wallet["id"])
    again = api.post(
        "/api/v1/split-rules",
        json={
            "name": "Again",
            "destination_type": "wallet",
            "destination_id": wallet["id"],
            "method": "fixed",
            "value": 5,
            "priority": 2,
        },
    )
    assert again.status_code == 409
    assert error(again)["code"] == "DESTINATION_HAS_RULE"
    assert error(again)["details"] == {"rule_id": first["id"]}

    missing = api.post(
        "/api/v1/split-rules",
        json={
            "name": "X",
            "destination_type": "wallet",
            "destination_id": str(uuid4()),
            "method": "fixed",
            "value": 5,
            "priority": 1,
        },
    )
    assert missing.status_code == 404
    assert error(missing)["code"] == "DESTINATION_NOT_FOUND"

    other = make_user(db_session)
    signed_in(client, other)
    assert client.get(f"/api/v1/split-rules/{first['id']}").status_code == 404


def test_rules_list_in_execution_order_and_filter_by_status(api: TestClient) -> None:
    second = new_rule(api, new_wallet(api, "A")["id"], name="Second", priority=2)
    first = new_rule(api, new_wallet(api, "B")["id"], name="First", priority=1)
    tie = new_rule(api, new_wallet(api, "C")["id"], name="Tie", priority=2)
    activate(api, first["id"])
    assert [r["name"] for r in api.get("/api/v1/split-rules").json()] == ["First", "Second", "Tie"]
    assert [r["id"] for r in api.get("/api/v1/split-rules?status=active").json()] == [first["id"]]
    assert [r["id"] for r in api.get("/api/v1/split-rules?status=draft").json()] == [
        second["id"],
        tie["id"],
    ]


def test_patch_changes_fields_and_bumps_the_version(api: TestClient) -> None:
    rule = new_rule(api, new_wallet(api)["id"])
    response = api.patch(
        f"/api/v1/split-rules/{rule['id']}",
        json={"method": "percentage", "value": 2000, "priority": 3},
    )
    assert response.status_code == 200
    body = response.json()
    assert (
        body["method"],
        body["percentage_bp"],
        body["fixed_amount_minor"],
        body["priority"],
    ) == ("percentage", 2000, None, 3)
    assert body["version"] == rule["version"] + 1

    no_value = api.patch(f"/api/v1/split-rules/{rule['id']}", json={"method": "fixed"})
    assert no_value.status_code == 422
    assert "value" in error(no_value)["fields"]


def test_pause_resume_and_delete(api: TestClient) -> None:
    wallet = new_wallet(api)
    rule = new_rule(api, wallet["id"])
    assert api.post(f"/api/v1/split-rules/{rule['id']}/pause").status_code == 409
    assert error(api.post(f"/api/v1/split-rules/{rule['id']}/resume"))["code"] == "RULE_IS_DRAFT"
    activate(api, rule["id"])

    paused = api.post(f"/api/v1/split-rules/{rule['id']}/pause").json()
    assert paused["status"] == "paused" and paused["paused_at"]
    assert [r["code"] for r in paused["readiness"]["reasons"]] == ["RULE_PAUSED"]
    assert api.post(f"/api/v1/split-rules/{rule['id']}/resume").json()["status"] == "active"

    assert api.delete(f"/api/v1/split-rules/{rule['id']}").status_code == 204
    assert api.get(f"/api/v1/split-rules/{rule['id']}").status_code == 404
    assert api.get("/api/v1/split-rules").json() == []
    assert api.get(f"/api/v1/wallets/{wallet['id']}").json()["linked_rule"] is None
    # The destination is free for a new rule.
    new_rule(api, wallet["id"])


def test_removing_a_wallet_with_its_rule(api: TestClient) -> None:
    wallet = new_wallet(api)
    rule = new_rule(api, wallet["id"])
    blocked = api.delete(f"/api/v1/wallets/{wallet['id']}")
    assert error(blocked)["code"] == "WALLET_HAS_RULE"
    assert error(blocked)["details"]["rule_id"] == rule["id"]
    assert api.delete(f"/api/v1/wallets/{wallet['id']}?delete_rule=true").status_code == 204
    assert api.get("/api/v1/split-rules").json() == []


def test_beneficiary_rules_can_run(api: TestClient, db_session: Session, user: User) -> None:
    person = add_beneficiary(db_session, user.id)
    rule = new_rule(api, str(person.id), destination_type="beneficiary")
    assert rule["destination"]["masked_account"] == "******4857"
    active = activate(api, rule["id"])
    # Recorded at split time (and sent once payouts are switched on): nothing says unavailable.
    assert active["readiness"]["reasons"] == []
    assert api.get("/api/v1/beneficiaries").json()[0]["linked_rule"]["id"] == rule["id"]


def test_summary_totals_and_warnings(api: TestClient, db_session: Session, user: User) -> None:
    pay_salary(db_session, user.id, 850_000_00)
    activate(api, new_rule(api, new_wallet(api, "A")["id"], method="percentage", value=9000)["id"])
    activate(
        api,
        new_rule(api, new_wallet(api, "B")["id"], method="fixed", value=100_000_00, priority=2)[
            "id"
        ],
    )
    summary = api.get("/api/v1/split-rules/summary").json()
    assert summary["active_percentage_bp_total"] == 9000
    assert summary["active_fixed_total_minor"] == 100_000_00
    assert summary["last_salary_minor"] == 850_000_00
    assert [w["code"] for w in summary["warnings"]] == ["RULES_EXCEED_SALARY"]

    activate(
        api,
        new_rule(api, new_wallet(api, "C")["id"], method="percentage", value=2500, priority=3)[
            "id"
        ],
    )
    warning = api.get("/api/v1/split-rules/summary").json()["warnings"][0]
    assert warning["code"] == "PERCENTAGE_OVER_100"
    assert warning["message"].startswith("Your active rules add up to 115% of your salary.")
