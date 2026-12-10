"""Integration tests for provider webhook endpoints."""

from collections.abc import Iterator
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.integrations.kyc import didit_webhook
from app.integrations.kyc.base import NormalizedDecision
from app.modules.kyc import service as kyc_service
from app.modules.kyc.models import KycVerification, WebhookEvent
from app.modules.users.models import User

URL = "/api/v1/webhooks/didit"
SECRET = "fake-webhook-secret"


@pytest.fixture(autouse=True)
def webhook_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    # Independent of any DIDIT_WEBHOOK_SECRET in a local .env.
    monkeypatch.setenv("DIDIT_WEBHOOK_SECRET", SECRET)
    monkeypatch.setenv("KYC_PROVIDER", "fake")


@pytest.fixture
def verification(db_session: Session) -> Iterator[KycVerification]:
    user = User(
        email=f"{uuid4()}@example.com", password_hash="x", first_name="Ada", last_name="Obi"
    )
    db_session.add(user)
    db_session.flush()
    session_id = f"fake-{uuid4()}"
    row = KycVerification(
        user_id=user.id,
        country_code="NG",
        method="bvn",
        provider="fake",
        provider_session_id=session_id,
        workflow_id="wf",
        overall_status="in_progress",
        next_action_code="CONTINUE_VERIFICATION",
    )
    db_session.add(row)
    db_session.commit()
    kyc_service._fake.sessions[session_id] = NormalizedDecision(
        "In Progress", "not_started", "not_started", "unknown", None, None, datetime.now(UTC)
    )
    yield row
    kyc_service._fake.sessions.pop(session_id, None)


def payload(session_id: str, **overrides: object) -> dict[str, object]:
    return {
        "event_id": str(uuid4()),
        "session_id": session_id,
        "status": "Approved",
        "webhook_type": "status.updated",
        "timestamp": int(datetime.now(UTC).timestamp()),
        "vendor_data": "user",
        **overrides,
    }


def post(client: TestClient, body: dict[str, object], secret: str = SECRET):  # type: ignore[no-untyped-def]
    headers = {**didit_webhook.sign(body, secret), "Content-Type": "application/json"}
    return client.post(URL, content=didit_webhook.raw_body(body), headers=headers)


def events(db_session: Session) -> int:
    db_session.expire_all()
    return db_session.scalar(select(func.count()).select_from(WebhookEvent)) or 0


def test_signed_status_event_updates_the_verification_from_the_provider(
    client: TestClient, db_session: Session, verification: KycVerification
) -> None:
    session_id = verification.provider_session_id or ""
    kyc_service._fake.set_status(session_id, "Approved")
    # The body claims "Declined"; the provider's decision (Approved) is what counts.
    response = post(client, payload(session_id, status="Declined"))

    assert response.status_code == 200
    db_session.expire_all()
    row = db_session.get(KycVerification, verification.id)
    assert row is not None and row.overall_status == "approved"
    event = db_session.scalar(select(WebhookEvent))
    assert event is not None and event.status == "processed" and event.attempts == 1
    assert "decision" not in event.payload_redacted and "vendor_data" not in event.payload_redacted


def test_duplicate_deliveries_are_acknowledged_once(
    client: TestClient, db_session: Session, verification: KycVerification
) -> None:
    body = payload(verification.provider_session_id or "", status="In Review")
    assert post(client, body).json() == {"status": "accepted"}
    assert post(client, body).json() == {"status": "duplicate"}
    assert events(db_session) == 1


def test_bad_signature_is_refused_and_not_recorded(
    client: TestClient, db_session: Session, verification: KycVerification
) -> None:
    response = post(client, payload(verification.provider_session_id or ""), secret="wrong" * 8)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_WEBHOOK_SIGNATURE"
    assert events(db_session) == 0


def test_replay_with_old_signed_timestamp_is_refused_even_with_a_fresh_header(
    client: TestClient, db_session: Session, verification: KycVerification
) -> None:
    old = int(datetime.now(UTC).timestamp()) - 3600
    body = payload(verification.provider_session_id or "", timestamp=old)
    headers = {
        **didit_webhook.sign(body, SECRET),
        "X-Timestamp": str(int(datetime.now(UTC).timestamp())),
        "Content-Type": "application/json",
    }
    response = client.post(URL, content=didit_webhook.raw_body(body), headers=headers)
    assert response.status_code == 401
    assert events(db_session) == 0


def test_other_event_types_and_unknown_sessions_are_acknowledged_but_ignored(
    client: TestClient, db_session: Session
) -> None:
    transaction = payload("", webhook_type="transaction.created", status="APPROVED")
    unknown = payload(f"fake-{uuid4()}")
    assert post(client, transaction).status_code == 200
    assert post(client, unknown).status_code == 200
    db_session.expire_all()
    assert {event.status for event in db_session.scalars(select(WebhookEvent))} == {"ignored"}


def test_provider_failure_is_recorded_without_failing_the_delivery(
    client: TestClient, db_session: Session, verification: KycVerification
) -> None:
    session_id = verification.provider_session_id or ""
    kyc_service._fake.sessions.pop(session_id)  # the fake raises on unknown sessions
    assert post(client, payload(session_id)).status_code == 200
    db_session.expire_all()
    event = db_session.scalar(select(WebhookEvent))
    assert event is not None and event.status == "failed" and event.last_error == "KeyError"
    row = db_session.get(KycVerification, verification.id)
    assert row is not None and row.overall_status == "in_progress"
