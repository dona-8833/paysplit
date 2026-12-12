"""Profile Basics countries and the verification choices each country gets."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.users.models import User


@pytest.fixture(autouse=True)
def settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("KYC_PROVIDER", "fake")


@pytest.fixture
def api(client: TestClient, db_session: Session) -> TestClient:
    user = User(
        email=f"{uuid4()}@example.com",
        password_hash="x",
        first_name="Ada",
        last_name="Obi",
        email_verified_at=datetime.now(UTC),
    )
    db_session.add(user)
    db_session.commit()
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def test_many_countries_are_offered_with_their_dial_codes(api: TestClient) -> None:
    countries = {item["country_code"]: item for item in api.get("/api/v1/meta/countries").json()}

    assert countries["NG"]["dial_code"] == "+234"
    assert countries["GH"] == {"country_code": "GH", "name": "Ghana", "dial_code": "+233"}
    assert countries["GB"]["dial_code"] == "+44"
    assert len(countries) > 10


def test_nigeria_offers_nigeria_identity_and_international_id(api: TestClient) -> None:
    saved = api.put("/api/v1/me/profile", json={"country_code": "NG", "phone": "08034567890"})
    assert saved.status_code == 200

    methods = api.get("/api/v1/kyc/config").json()["methods"]

    assert [(m["key"], m["region"]) for m in methods] == [
        ("bvn", "nigeria"),
        ("nin", "nigeria"),
        ("passport", "international"),
        ("drivers_license", "international"),
    ]


def test_other_countries_verify_with_an_international_id(api: TestClient) -> None:
    saved = api.put("/api/v1/me/profile", json={"country_code": "GH", "phone": "024 123 4567"})
    assert saved.status_code == 200
    assert saved.json()["phone_e164"] == "+233241234567"

    methods = api.get("/api/v1/kyc/config").json()["methods"]

    assert {m["region"] for m in methods} == {"international"}
    assert api.post("/api/v1/kyc/sessions", json={"method": "bvn"}).status_code == 422
    assert api.post("/api/v1/kyc/sessions", json={"method": "passport"}).status_code == 201


def test_a_number_from_another_country_is_refused(api: TestClient) -> None:
    refused = api.put("/api/v1/me/profile", json={"country_code": "GH", "phone": "08034567890"})

    assert refused.status_code == 422


def test_every_method_has_a_workflow_when_only_the_bvn_and_nin_settings_are_set(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.kyc.jurisdictions import enabled_jurisdiction, validate_workflows

    monkeypatch.setenv("KYC_PROVIDER", "didit")
    monkeypatch.setenv("DIDIT_WORKFLOW_ID_NG", "")
    monkeypatch.setenv("DIDIT_WORKFLOW_ID_NG_BVN", "wf-bvn")
    monkeypatch.setenv("DIDIT_WORKFLOW_ID_NG_NIN", "wf-nin")
    monkeypatch.setenv("DIDIT_WORKFLOW_ID_INTERNATIONAL", "")

    validate_workflows()  # the app starts
    nigeria = enabled_jurisdiction("NG")
    assert nigeria is not None
    workflows = {m.key: m.workflow_setting for m in nigeria.methods}
    assert workflows == {
        "bvn": "wf-bvn",
        "nin": "wf-nin",
        "passport": "wf-bvn",
        "drivers_license": "wf-bvn",
    }
