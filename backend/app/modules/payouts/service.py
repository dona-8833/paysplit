"""Bank payouts to beneficiaries through the payments provider (off unless PAYOUTS_MODE=provider).

In "ledger" mode (the default) a split books each beneficiary transfer as successful and nothing
is sent; switching to "provider" sends every transfer made from then on (not earlier ones).
In "provider" mode a split books each beneficiary share out of the salary account into a payouts
clearing account and records a pending `beneficiary_transfer`. This module then sends it:

- The provider reference is derived from the transaction id, so a retry can never pay twice: the
  transfer is verified first, and only started if the provider has no record of it.
- Success marks the transfer successful and emails the receipt.
- Failure or reversal puts the money back in the salary account (one reversing journal), records
  a `transfer_reversal` linked to the transfer, and emails the customer.
- A provider error or timeout leaves the transfer pending; the retry job picks it up again, and
  gives up (and returns the money) only after `payouts_give_up_hours` with no answer.

Account numbers are decrypted only to create the provider's recipient and are never logged.
"""

import asyncio
import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from uuid import UUID

from cryptography.exceptions import InvalidTag
from sqlalchemy import Connection, Engine, event, select
from sqlalchemy.orm import Session, SessionTransaction

from app.core import crypto
from app.core.config import get_settings
from app.integrations.payments.base import ProviderError, ProviderTimeout
from app.modules.beneficiaries.models import Beneficiary
from app.modules.ledger.models import LedgerAccount
from app.modules.ledger.service import create_account, post_journal
from app.modules.notifications import money as money_emails
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.transactions.models import Transaction
from app.modules.transactions.service import new_transaction
from app.modules.users.models import User

logger = logging.getLogger(__name__)

PAYOUT_KIND = "payout"
CLEARING = "external:payouts"
SUCCESS = {"success"}
FAILED = {"failed", "abandoned", "rejected"}
REVERSED = {"reversed"}


def enabled() -> bool:
    return get_settings().payouts_mode == "provider"


def now() -> datetime:
    return datetime.now(UTC)


def reference_for(transaction_id: UUID) -> str:
    """The provider's reference for this payout: fixed, so the provider can de-duplicate it."""
    return f"paysplit-{transaction_id.hex}"


def payouts_account(session: Session) -> LedgerAccount:
    """Money on its way out to beneficiaries' banks (an external account: it mirrors the
    provider, as `external:<provider>` does for money coming in)."""
    existing = session.scalar(select(LedgerAccount).where(LedgerAccount.code == CLEARING))
    return existing or create_account(session, CLEARING, "external")


# Booking (called by the split engine, inside its transaction)


def book(
    session: Session,
    salary: LedgerAccount,
    idempotency_key: str,
    amount_minor: int,
    description: str,
):  # type: ignore[no-untyped-def]
    """Moves a beneficiary share out of the salary account, pending the bank transfer."""
    return post_journal(
        session,
        PAYOUT_KIND,
        idempotency_key,
        [(salary, "D", amount_minor), (payouts_account(session), "C", amount_minor)],
        description=description,
    )


# Sending


def _provider():  # type: ignore[no-untyped-def]
    from app.modules.salary_account.service import provider

    return provider()


def _locked(session: Session, transaction_id: UUID) -> Transaction | None:
    return session.scalar(
        select(Transaction)
        .where(Transaction.id == transaction_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


class UnreadableDetails(Exception):
    """The beneficiary's saved account number can't be decrypted with the configured keys."""


async def _recipient(session: Session, beneficiary: Beneficiary) -> str:
    if beneficiary.provider_recipient_ref:
        return beneficiary.provider_recipient_ref
    try:
        number = crypto.decrypt(beneficiary.account_number_enc, get_settings().beneficiary_enc_keys)
    except (ValueError, KeyError, InvalidTag):
        raise UnreadableDetails from None  # never log the stored value
    ref = await _provider().create_recipient(
        beneficiary.bank_code, number, beneficiary.account_name or beneficiary.name
    )
    beneficiary.provider_recipient_ref = ref
    session.flush()
    return ref


async def _lookup(reference: str) -> dict[str, object] | None:
    """The provider's record of this transfer, or None if it has none (or can't say)."""
    try:
        return await _provider().verify_transfer(reference)
    except (ProviderError, ProviderTimeout):
        return None


async def advance(session: Session, transaction_id: UUID) -> str:
    """Moves one pending payout on: sends it, or reads its outcome. Commits. Returns its status."""
    txn = _locked(session, transaction_id)
    if txn is None or txn.type != "beneficiary_transfer" or txn.status != "pending":
        session.rollback()
        return txn.status if txn is not None else "missing"
    reference = txn.provider_reference or reference_for(txn.id)
    found = await _lookup(reference) if txn.provider_reference else None
    if found is None:
        beneficiary = session.get(Beneficiary, txn.destination_id)
        if beneficiary is None:
            _fail(session, txn, "failed", "The beneficiary was removed.")
            session.commit()
            return txn.status
        try:
            recipient = await _recipient(session, beneficiary)
            txn.provider_reference = reference
            session.commit()  # remember we asked, before asking
            txn = _locked(session, transaction_id)
            if txn is None or txn.status != "pending":
                session.rollback()
                return txn.status if txn is not None else "missing"
            found = await _provider().initiate_transfer(
                txn.amount_minor, recipient, reference, beneficiary.narration or "PaySplit"
            )
        except UnreadableDetails:
            logger.error("Payout %s: beneficiary account details can't be decrypted", txn.id)
            session.rollback()
            txn = _locked(session, transaction_id)
            if txn is not None and txn.status == "pending":
                _fail(session, txn, "failed", "The beneficiary's bank details need updating.")
            session.commit()
            return txn.status if txn is not None else "missing"
        except (ProviderError, ProviderTimeout) as error:
            # Unknown outcome: stay pending; the provider de-duplicates the reference on retry.
            logger.warning("Payout %s not confirmed yet: %s", txn.id, type(error).__name__)
            _give_up_if_stale(session, txn)
            session.commit()
            return txn.status
    apply_outcome(session, txn, str(found.get("status") or ""))
    session.commit()
    return txn.status


def apply_outcome(session: Session, txn: Transaction, provider_status: str) -> None:
    """Applies the provider's word on a payout (caller holds the row lock and commits)."""
    if txn.status != "pending":
        return
    if provider_status in SUCCESS:
        _succeed(session, txn)
    elif provider_status in REVERSED:
        _fail(session, txn, "reversed", "The bank sent the money back.")
    elif provider_status in FAILED:
        _fail(session, txn, "failed", "The bank didn't accept the transfer.")
    # Anything else (pending, processing, otp) is still in flight at the provider: wait for it.


def _give_up_if_stale(session: Session, txn: Transaction) -> None:
    """Only called when the provider has no record of the transfer: after long enough, the money
    goes back to the salary account. A transfer the provider knows about is never given up on."""
    created = txn.created_at if txn.created_at.tzinfo else txn.created_at.replace(tzinfo=UTC)
    if now() - created > timedelta(hours=get_settings().payouts_give_up_hours):
        _fail(session, txn, "failed", "The transfer couldn't be confirmed in time.")


def _allocation(
    session: Session, txn: Transaction
) -> tuple[SplitAllocation | None, SplitExecution | None]:
    row = session.get(SplitAllocation, txn.split_allocation_id) if txn.split_allocation_id else None
    execution = (
        session.get(SplitExecution, txn.split_execution_id) if txn.split_execution_id else None
    )
    return row, execution


def _settle(session: Session, txn: Transaction, status: str) -> None:
    from app.modules.splits.engine import _status

    row, execution = _allocation(session, txn)
    if row is not None:
        row.status = row.transaction_status = status
        if status != "successful":
            row.actual_minor = 0
    if execution is not None:
        execution.pending_minor = max(0, execution.pending_minor - txn.amount_minor)
        if status == "successful":
            execution.transferred_beneficiaries_minor += txn.amount_minor
        execution.remaining_minor = (
            execution.available_minor
            - execution.allocated_wallets_minor
            - execution.transferred_beneficiaries_minor
            - execution.pending_minor
        )
        session.flush()
        rows = list(
            session.scalars(
                select(SplitAllocation).where(SplitAllocation.execution_id == execution.id)
            )
        )
        execution.status = _status(rows)


def _succeed(session: Session, txn: Transaction) -> None:
    txn.status, txn.completed_at = "successful", now()
    _settle(session, txn, "successful")
    user = session.get(User, txn.user_id)
    if user is not None:
        name = txn.destination_label.removesuffix(" beneficiary") if txn.destination_label else ""
        money_emails.transfer_receipt(
            session,
            user,
            txn.split_allocation_id or txn.id,
            name,
            txn.amount_minor,
            txn.completed_at,
        )


def _fail(session: Session, txn: Transaction, status: str, reason: str) -> None:
    """Puts the money back in the salary account and tells the customer."""
    from app.modules.splits.engine import active_salary_account, salary_ledger

    user = session.get(User, txn.user_id)
    account = active_salary_account(session, user) if user is not None else None
    txn.status, txn.failure_reason, txn.completed_at = status, reason, now()
    _settle(session, txn, "failed")
    if user is None or account is None:
        # Nowhere to return it automatically: leave it in clearing for an operator to resolve.
        logger.error("Payout %s failed but the salary account is gone", txn.id)
        return
    journal = post_journal(
        session,
        PAYOUT_KIND,
        f"payout-reversal:{txn.id}",
        [
            (payouts_account(session), "D", txn.amount_minor),
            (salary_ledger(session, account), "C", txn.amount_minor),
        ],
        description=f"Returned: {txn.description}",
    )
    reversal = new_transaction(
        session,
        user_id=user.id,
        type="transfer_reversal",
        status="successful",
        direction="in",
        description=f"Returned: {txn.description}",
        source_label=txn.destination_label,
        destination_label="Salary account",
        destination_category=txn.destination_category,
        source_type="beneficiary",
        destination_type="salary_account",
        amount_minor=txn.amount_minor,
        split_execution_id=txn.split_execution_id,
        split_rule_id=txn.split_rule_id,
        related_transaction_id=txn.id,
        completed_at=journal.posted_at,
    )
    journal.transaction_id = reversal.id
    name = txn.destination_label.removesuffix(" beneficiary") if txn.destination_label else ""
    money_emails.transfer_failed(
        session, user, txn.id, name, txn.amount_minor, reason, txn.completed_at
    )


def pending_ids(session: Session, limit: int = 200) -> list[UUID]:
    return list(
        session.scalars(
            select(Transaction.id)
            .where(Transaction.type == "beneficiary_transfer", Transaction.status == "pending")
            .order_by(Transaction.created_at)
            .limit(limit)
        )
    )


def by_reference(session: Session, reference: str) -> Transaction | None:
    return session.scalar(
        select(Transaction).where(
            Transaction.type == "beneficiary_transfer", Transaction.provider_reference == reference
        )
    )


# Sending once the split has committed

_PENDING = "payouts_to_send"
_COMMITTED = "payouts_committed"
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="payouts")


def send_after_commit(session: Session, transaction_id: UUID) -> None:
    session.info.setdefault(_PENDING, []).append(transaction_id)


def run_pending(engine: Engine | Connection, ids: list[UUID]) -> None:
    for transaction_id in ids:
        try:
            with Session(bind=engine) as session:
                asyncio.run(advance(session, transaction_id))
        except Exception:  # noqa: BLE001 - one stuck payout must not stop the others
            logger.exception("Payout %s could not be advanced", transaction_id)


def _submit(job: Callable[[], None]) -> None:
    """Runs `job` off the request; tests may replace this to run it in place."""
    _executor.submit(job)


@event.listens_for(Session, "after_commit")
def _mark_committed(session: Session) -> None:
    if session.info.get(_PENDING):
        session.info[_COMMITTED] = session.info.pop(_PENDING)


@event.listens_for(Session, "after_rollback")
def _forget_rolled_back(session: Session) -> None:
    session.info.pop(_PENDING, None)


@event.listens_for(Session, "after_transaction_end")
def _send_committed(session: Session, transaction: SessionTransaction) -> None:
    if transaction.parent is not None:
        return
    ids = session.info.pop(_COMMITTED, None)
    if not ids:
        return
    bind = session.get_bind()
    engine = bind.engine if isinstance(bind, Connection) else bind
    _submit(lambda: run_pending(engine, ids))
