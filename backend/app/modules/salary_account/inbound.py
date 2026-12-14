"""Money arriving in a salary account (FR-11, FR-32): one confirmed payment, booked once.

A credit is only recorded after the provider confirms it (the webhook re-verifies the reference).
It becomes a confirmed SalaryPayment, a balanced ledger journal into the salary account, and a
"Salary received" transaction. A credit that matches an admin's open test pay-in run is marked as
that run's ("Test salary pay-in"). Then the automatic split runs, once per pay cycle.

Account numbers are never logged.
"""

import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.admin.models import PayinRun
from app.modules.ledger.models import LedgerAccount
from app.modules.ledger.service import create_account, post_journal
from app.modules.notifications import money as money_emails
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryAccount, SalaryPayment
from app.modules.splits import service as splits_service
from app.modules.transactions.service import TEST_PAYIN_SOURCE, new_transaction
from app.modules.users.models import User

logger = logging.getLogger(__name__)

ADMIN_ORIGIN = "admin_test_payin"


@dataclass(frozen=True)
class InboundCredit:
    provider: str
    reference: str
    amount_minor: int
    sender_name: str | None = None
    sender_account_masked: str | None = None
    narration: str | None = None
    paid_at: datetime | None = None


def now() -> datetime:
    return datetime.now(UTC)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def clearing_account(session: Session, provider: str) -> LedgerAccount:
    """Where provider money comes from in the ledger: one external account per provider."""
    code = f"external:{provider}"
    existing = session.scalar(select(LedgerAccount).where(LedgerAccount.code == code))
    return existing or create_account(session, code, "external")


def find_open_run(
    session: Session, user_id: UUID, amount_minor: int, narration: str | None
) -> PayinRun | None:
    """The admin pay-in this credit pays: same user and amount, still waiting, narration first."""
    runs = list(
        session.scalars(
            select(PayinRun)
            .where(
                PayinRun.user_id == user_id,
                PayinRun.status == "awaiting_payment",
                PayinRun.amount_submitted_minor == amount_minor,
            )
            .order_by(PayinRun.created_at, PayinRun.id)
            .with_for_update()
        ).all()
    )
    runs = [run for run in runs if _aware(run.expires_at) > now()]
    text = (narration or "").upper()
    for run in runs:
        if run.narration.upper() in text:
            return run
    return runs[0] if runs else None


def record_credit(
    session: Session,
    account: SalaryAccount,
    credit: InboundCredit,
    run: PayinRun | None = None,
) -> tuple[SalaryPayment, bool]:
    """(payment, created). A reference already recorded returns the existing payment."""
    existing = session.scalar(
        select(SalaryPayment).where(SalaryPayment.provider_reference == credit.reference)
    )
    if existing is not None:
        return existing, False
    confirmed_at = credit.paid_at or now()
    is_admin = run is not None
    payment = SalaryPayment(
        user_id=account.user_id,
        salary_account_id=account.id,
        provider=credit.provider,
        provider_reference=credit.reference,
        amount_minor=credit.amount_minor,
        sender_name=credit.sender_name,
        sender_account_masked=credit.sender_account_masked,
        narration=credit.narration,
        status="confirmed",
        is_test=account.is_test or is_admin,
        origin=ADMIN_ORIGIN if is_admin else "customer",
        payin_run_id=run.id if run is not None else None,
        received_at=now(),
        confirmed_at=confirmed_at,
    )
    session.add(payment)
    session.flush()
    salary = salary_service.ledger_for(session, account)
    journal = post_journal(
        session,
        "salary",
        f"salary:{credit.provider}:{credit.reference}",
        [
            (clearing_account(session, credit.provider), "D", credit.amount_minor),
            (salary, "C", credit.amount_minor),
        ],
        description="Test salary pay-in" if is_admin else "Salary received",
    )
    transaction = new_transaction(
        session,
        user_id=account.user_id,
        type="salary_credit",
        status="successful",
        direction="in",
        description="Test salary pay-in" if is_admin else "Salary received",
        source_label=credit.sender_name or ("PaySplit (test)" if is_admin else "Salary"),
        destination_label="Salary account",
        source_type=TEST_PAYIN_SOURCE if is_admin else "external",
        destination_type="salary_account",
        destination_id=account.id,
        amount_minor=credit.amount_minor,
        salary_payment_id=payment.id,
        provider_reference=credit.reference,
        is_test=payment.is_test,
        completed_at=confirmed_at,
    )
    journal.transaction_id = transaction.id
    payment.ledger_journal_id = journal.id
    payment.transaction_id = transaction.id
    if run is not None:
        run.status = "confirmed"
        run.salary_payment_id = payment.id
        run.provider_reference = credit.reference
        run.updated_at = now()
    session.flush()
    return payment, True


def ingest(
    session: Session, account: SalaryAccount, credit: InboundCredit, *, trigger: str | None = None
) -> tuple[SalaryPayment, bool]:
    """Records a verified credit, links it to an open admin pay-in, then splits it automatically.

    `trigger` names the split's trigger when the caller knows it ("demo" for the demo account's
    test salary). The caller commits.
    """
    run = find_open_run(session, account.user_id, credit.amount_minor, credit.narration)
    payment, created = record_credit(session, account, credit, run)
    if not created:
        return payment, False
    user = session.get(User, account.user_id)
    if user is not None:
        money_emails.salary_received(
            session,
            user,
            payment.id,
            payment.amount_minor,
            payment.sender_name,
            payment.confirmed_at or payment.received_at,
        )
        splits_service.on_salary_confirmed(
            session,
            user,
            payment,
            trigger=trigger or ("admin" if run is not None else "automatic"),
        )
    if run is not None:
        from app.modules.admin.payins import close_if_finished

        close_if_finished(session, run)
    return payment, True
