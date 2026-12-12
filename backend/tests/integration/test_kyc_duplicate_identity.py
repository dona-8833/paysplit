"""The same ID verified on a second account: held for review in production, allowed in a sandbox."""

import asyncio
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from app.integrations.kyc.base import NormalizedDecision
from app.modules.kyc import service
from app.modules.kyc.models import KycVerification
from app.modules.users.models import User

BVN = "22222222222"


@pytest.fixture(autouse=True)
def fake_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("KYC_PROVIDER", "fake")
    monkeypatch.setenv("KYC_MAX_SESSIONS_PER_DAY", "10")


def make_user(db_session: Session) -> User:
    row = User(
        email=f"{uuid4()}@example.com",
        password_hash="x",
        first_name="Ada",
        last_name="Obi",
        country_code="NG",
        phone_e164="+2348034567890",
    )
    db_session.add(row)
    db_session.commit()
    return row


def approve(db_session: Session, user: User) -> KycVerification:
    row = asyncio.run(service.create(db_session, user, "bvn"))
    decision = NormalizedDecision(
        status_raw="Approved",
        identity_status_raw="Approved",
        liveness_status_raw="Approved",
        name_match="match",
        id_number=BVN,
        reason_raw=None,
        updated_at=None,
    )
    service.apply_decision(db_session, row, decision, "webhook")
    db_session.commit()
    db_session.refresh(user)
    return row


def test_a_duplicate_id_is_held_and_the_user_status_says_so(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("KYC_BLOCK_DUPLICATE_IDENTITY", "true")
    approve(db_session, make_user(db_session))
    second = make_user(db_session)
    row = approve(db_session, second)

    assert row.overall_status == "pending_review"
    # The account isn't treated as verified anywhere (admin, capabilities).
    assert second.kyc_status == "pending_review"
    out = service.status_out(row)
    assert out["next_action"] == {
        "code": "CONTACT_SUPPORT",
        "message": service.REASON_MESSAGES["DUPLICATE_IDENTITY"],
        "step": "identity",
    }


def test_sandbox_test_numbers_shared_by_accounts_are_approved(db_session: Session) -> None:
    approve(db_session, make_user(db_session))
    second = make_user(db_session)
    row = approve(db_session, second)

    assert row.overall_status == "approved"
    assert second.kyc_status == "approved"
