"""Paystack salary credits: duplicates, out-of-order and unmatched deliveries (risk 13-02), and the
pay cycle a credit counts towards (risk 13-03)."""

import asyncio
import hashlib
import hmac
import json
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.integrations.payments.paystack import PaystackProvider
from app.modules.kyc.models import WebhookEvent
from app.modules.ledger.models import LedgerJournal
from app.modules.salary_account.models import SalaryAccount, SalaryPayment, UnmatchedCredit
from app.modules.splits import service as splits_service
from app.modules.users.models import User
from tests.integration.split_helpers import make_user

URL = "/api/v1/webhooks/paystack"
#: A placeholder test key, never a real one: it signs the test deliveries (legacy signature).
SECRET = "sk_test_" + "x" * 24
OWN_NUMBER = "9012345678"  # make_user's salary account number


@pytest.fixture(autouse=True)
def paystack_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "paystack")
    monkeypatch.setenv("PAYSTACK_MODE", "test")
    monkeypatch.setenv("PAYSTACK_PREFERRED_BANK", "test-bank")
    monkeypatch.setenv("PAYSTACK_SECRET_KEY", SECRET)
    monkeypatch.setenv("PAYSTACK_WEBHOOK_SIGNING_SECRET", "")
    monkeypatch.setenv("PAYSTACK_WEBHOOK_IP_ALLOWLIST", "")
    monkeypatch.setenv("LIMITS", "{}")


@pytest.fixture
def verified(monkeypatch: pytest.MonkeyPatch) -> dict[str, dict[str, object]]:
    """What Paystack's verify endpoint reports, per reference. No network calls."""
    answers: dict[str, dict[str, object]] = {}

    async def verify_inbound(_: PaystackProvider, reference: str) -> dict[str, object]:
        return answers[reference]

    monkeypatch.setattr(PaystackProvider, "verify_inbound", verify_inbound)
    return answers


@pytest.fixture
def user(db_session: Session, fake_email_client: object) -> User:
    return make_user(db_session)


def success(amount_minor: int, receiver: str = OWN_NUMBER) -> dict[str, object]:
    return {
        "status_raw": "success",
        "amount_minor": amount_minor,
        "currency": "NGN",
        "receiver_account_number": receiver,
        "paid_at": "2026-03-25T09:00:00Z",
        "is_available": True,
    }


def deliver(client: TestClient, reference: str, receiver: str, amount_minor: int) -> str:
    raw = json.dumps(
        {
            "event": "charge.success",
            "data": {
                "reference": reference,
                "amount": amount_minor,
                "currency": "NGN",
                "channel": "dedicated_nuban",
                "authorization": {"receiver_bank_account_number": receiver},
                "customer": {"first_name": "Acme"},
            },
        }
    ).encode()
    signature = hmac.new(SECRET.encode(), raw, hashlib.sha512).hexdigest()
    response = client.post(URL, content=raw, headers={"x-paystack-signature": signature})
    assert response.status_code == 200, response.text
    return str(response.json()["status"])


def count(db_session: Session, model: type) -> int:
    db_session.expire_all()
    return int(db_session.scalar(select(func.count()).select_from(model)) or 0)


def event_for(db_session: Session, reference: str) -> WebhookEvent:
    db_session.expire_all()
    return db_session.scalars(
        select(WebhookEvent).where(WebhookEvent.external_id == f"charge.success:{reference}")
    ).one()


def test_a_duplicate_delivery_books_the_salary_once(
    client: TestClient, db_session: Session, user: User, verified: dict
) -> None:
    reference = f"ref-{uuid4()}"
    verified[reference] = success(400_000_00)

    assert deliver(client, reference, OWN_NUMBER, 400_000_00) == "accepted"
    assert deliver(client, reference, OWN_NUMBER, 400_000_00) == "duplicate"

    assert count(db_session, SalaryPayment) == 1
    assert count(db_session, UnmatchedCredit) == 0


def test_the_amount_comes_from_paystack_not_the_delivery(
    client: TestClient, db_session: Session, user: User, verified: dict
) -> None:
    reference = f"ref-{uuid4()}"
    verified[reference] = success(400_000_00)

    deliver(client, reference, OWN_NUMBER, 1)

    payment = db_session.scalars(select(SalaryPayment)).one()
    assert payment.amount_minor == 400_000_00


def test_a_credit_for_an_unknown_number_is_kept_not_dropped(
    client: TestClient, db_session: Session, user: User, verified: dict
) -> None:
    reference = f"ref-{uuid4()}"
    verified[reference] = success(250_000_00, receiver="9999999999")
    journals = count(db_session, LedgerJournal)

    deliver(client, reference, "9999999999", 250_000_00)

    parked = db_session.scalars(select(UnmatchedCredit)).one()
    assert (parked.provider_reference, parked.amount_minor) == (reference, 250_000_00)
    assert parked.receiver_account_number == "9999999999"
    assert parked.status == "open"
    assert parked.payload_redacted["reason"] == "NO_MATCHING_ACCOUNT"
    event = event_for(db_session, reference)
    assert (event.status, event.last_error) == ("unmatched", "NO_MATCHING_ACCOUNT")
    # Nothing is booked: no payment, no ledger movement.
    assert count(db_session, SalaryPayment) == 0
    assert count(db_session, LedgerJournal) == journals


def test_a_credit_before_the_account_is_ready_is_kept(
    client: TestClient, db_session: Session, verified: dict, fake_email_client: object
) -> None:
    """Out of order: the money arrives before PaySplit has the account's number."""
    user = make_user(db_session, approved=False)
    db_session.add(SalaryAccount(user_id=user.id, provider="paystack", status="pending"))
    db_session.commit()
    reference = f"ref-{uuid4()}"
    verified[reference] = success(100_000_00, receiver="9012340000")

    deliver(client, reference, "9012340000", 100_000_00)

    assert count(db_session, UnmatchedCredit) == 1
    assert count(db_session, SalaryPayment) == 0


def test_a_credit_paystack_places_elsewhere_is_kept_for_review(
    client: TestClient, db_session: Session, user: User, verified: dict
) -> None:
    reference = f"ref-{uuid4()}"
    verified[reference] = success(100_000_00, receiver="1111111111")

    deliver(client, reference, OWN_NUMBER, 100_000_00)

    parked = db_session.scalars(select(UnmatchedCredit)).one()
    assert parked.payload_redacted["reason"] == "ACCOUNT_MISMATCH"
    assert count(db_session, SalaryPayment) == 0


def test_a_credit_paystack_does_not_confirm_is_not_kept(
    client: TestClient, db_session: Session, user: User, verified: dict
) -> None:
    reference = f"ref-{uuid4()}"
    verified[reference] = {**success(100_000_00, "9999999999"), "is_available": False}

    deliver(client, reference, "9999999999", 100_000_00)

    assert count(db_session, UnmatchedCredit) == 0
    assert event_for(db_session, reference).last_error == "NOT_SUCCESSFUL"


def test_reprocessing_a_kept_credit_keeps_it_once(
    client: TestClient, db_session: Session, user: User, verified: dict
) -> None:
    from app.api.v1.webhooks import process_paystack_credit

    reference = f"ref-{uuid4()}"
    verified[reference] = success(100_000_00, receiver="9999999999")
    deliver(client, reference, "9999999999", 100_000_00)

    asyncio.run(process_paystack_credit(db_session, event_for(db_session, reference)))

    assert count(db_session, UnmatchedCredit) == 1


def test_a_salary_just_after_midnight_on_the_first_counts_towards_the_new_month(
    db_session: Session, user: User
) -> None:
    """00:30 in Lagos on 1 March is still 28 February in UTC: the cycle is the customer's month."""
    account = db_session.scalars(
        select(SalaryAccount).where(SalaryAccount.user_id == user.id)
    ).one()
    payment = SalaryPayment(
        user_id=user.id,
        salary_account_id=account.id,
        provider="paystack",
        provider_reference=f"ref-{uuid4()}",
        amount_minor=100_000_00,
        status="confirmed",
        confirmed_at=datetime(2026, 2, 28, 23, 30, tzinfo=UTC),
    )
    db_session.add(payment)
    db_session.commit()

    assert splits_service.pay_cycle(payment) == "2026-03"
