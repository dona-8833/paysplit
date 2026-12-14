"""Dedicated salary account provisioning (FR-07) and the expected salary schedule (FR-08)."""

import logging
import re
import secrets
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session, object_session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.integrations.payments.base import (
    DedicatedAccount,
    PaymentsProvider,
    ProviderError,
    ProviderTimeout,
)
from app.integrations.payments.fake import FakePaymentsProvider
from app.integrations.payments.paystack import PaystackProvider
from app.modules.ledger.models import LedgerAccount
from app.modules.ledger.service import create_account
from app.modules.notifications.service import notify
from app.modules.salary_account.models import SalaryAccount, SalaryPayment
from app.modules.salary_account.schedule import compute
from app.modules.users.models import User

MAX_ATTEMPTS = 5
TIMEZONES = {"NG": "Africa/Lagos"}
PROFILE_INCOMPLETE = "PROFILE_INCOMPLETE"
# Words in a provider error that point at the customer's profile rather than an outage.
PROFILE_ERROR_HINTS = ("phone", "first name", "first_name", "last name", "last_name")

logger = logging.getLogger(__name__)

_fake = FakePaymentsProvider()


class ProviderNotConfigured(ProviderError):
    pass


INTERNAL_BANK_NAME = "PaySplit"
INTERNAL_BANK_CODE = "000"


def provider() -> PaymentsProvider:
    name = get_settings().payments_provider
    if name in {"fake", "internal"}:
        return _fake
    if name == "paystack":
        return PaystackProvider()
    raise ProviderNotConfigured(f"Payments provider {name} is not available")


def ledger_for(session: Session, account: SalaryAccount) -> LedgerAccount:
    """The salary account's balance, kept in the ledger (created with the account)."""
    if account.ledger_account_id:
        existing = session.get(LedgerAccount, account.ledger_account_id)
        if existing:
            return existing
    created = create_account(session, f"salary:{account.id}", "salary", account.user_id)
    account.ledger_account_id = created.id
    session.flush()
    return created


def balance_minor(session: Session, account: SalaryAccount | None) -> int | None:
    if account is None or account.status != "active" or not account.ledger_account_id:
        return None if account is None or account.status != "active" else 0
    ledger = session.get(LedgerAccount, account.ledger_account_id)
    return ledger.balance_minor if ledger else 0


def _new_account_number(session: Session) -> str:
    """A random 10-digit account number no other PaySplit account has."""
    while True:
        number = "90" + "".join(secrets.choice("0123456789") for _ in range(8))
        taken = session.scalar(
            select(SalaryAccount.id).where(SalaryAccount.account_number == number)
        )
        if taken is None:
            return number


def _open_internally(session: Session, account: SalaryAccount, user: User) -> None:
    """PaySplit's own account: a random number, the user's name, and a ledger balance at zero."""
    account.provider_customer_ref = f"internal:{user.id}"
    account.provider_account_ref = account.provider_account_ref or f"internal:{account.id}"
    account.account_number = account.account_number or _new_account_number(session)
    account.account_name = f"{user.first_name} {user.last_name}".strip()
    account.bank_name = INTERNAL_BANK_NAME
    account.bank_code = INTERNAL_BANK_CODE
    account.status = "active"
    account.provisioned_at = datetime.now(UTC)
    account.failure_code = account.failure_message = None
    account.is_test = False
    ledger_for(session, account)
    _announce_ready(session, account)


def _announce_ready(session: Session, account: SalaryAccount) -> None:
    """Emails the customer that their salary account is open: once per account (unique event
    key). The bank name only; the account number stays in the app (the PII guard blocks it)."""
    user = session.get(User, account.user_id)
    if user is None:
        return
    notify(
        session,
        user,
        "salary_account_ready",
        f"salary_account_ready:{account.id}",
        {
            "heading": "Your PaySplit salary account is ready. Sign in to see its details "
            "and share them with your employer.",
            "bank": account.bank_name or "",
        },
    )


def required_fields() -> list[dict[str, object]]:
    try:
        fields = provider().capabilities().get("provisioning_fields", [])
    except ProviderError:
        return []
    return list(fields) if isinstance(fields, list) else []


def get_account(session: Session, user: User) -> SalaryAccount | None:
    return session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))


# Provisioning


def check_fields(submitted: dict[str, str]) -> dict[str, str]:
    """The provider's provisioning fields, validated. Sensitive values are never stored."""
    clean: dict[str, str] = {}
    errors: dict[str, str] = {}
    for field in required_fields():
        key = str(field["key"])
        value = (submitted.get(key) or "").strip()
        if not value:
            if field.get("required"):
                errors[key] = f"Enter your {str(field.get('label', key)).lower()}."
            continue
        pattern = field.get("pattern")
        if isinstance(pattern, str) and pattern and not re.fullmatch(pattern, value):
            errors[key] = f"Check your {str(field.get('label', key)).lower()}."
            continue
        clean[key] = value
    if errors:
        raise AppError("VALIDATION_ERROR", "Check the highlighted fields.", 422, fields=errors)
    return clean


def _apply(account: SalaryAccount, result: DedicatedAccount) -> None:
    account.provider_account_ref = result.account_ref or account.provider_account_ref
    account.provider_bank_slug = result.provider_bank_slug or account.provider_bank_slug
    if result.status == "active" and result.account_number:
        newly_active = account.status != "active"
        account.status = "active"
        account.account_number = result.account_number
        account.account_name = result.account_name
        account.bank_name = result.bank_name
        account.bank_code = result.bank_code
        account.provisioned_at = datetime.now(UTC)
        account.failure_code = account.failure_message = None
        session = object_session(account)
        if session is not None:
            session.flush()
            ledger_for(session, account)
            if newly_active:
                _announce_ready(session, account)
    elif result.status == "failed":
        _fail(account, "PROVIDER_REJECTED", "We couldn't open your salary account.")
    else:
        account.status = "pending"


def _fail(account: SalaryAccount, code: str, message: str) -> None:
    account.status = "failed"
    account.failure_code = code
    account.failure_message = message


def missing_profile(user: User) -> list[str]:
    """Profile details the provider needs to open an account, in words."""
    missing = []
    if not (user.first_name or "").strip() or not (user.last_name or "").strip():
        missing.append("full name")
    if not user.phone_e164:
        missing.append("phone number")
    return missing


def _profile_message(missing: list[str]) -> str:
    details = " and ".join(missing) if missing else "profile details"
    return f"Add your {details} to finish creating your salary account."


# Automatic opening after ID approval


def is_queued(account: SalaryAccount) -> bool:
    """Queued at ID approval (or after a profile fix) and not yet sent to the provider."""
    return (
        account.status == "pending"
        and not account.provider_customer_ref
        and not account.provider_account_ref
        and account.failure_code is None
    )


def queue(session: Session, user: User) -> SalaryAccount | None:
    """
    Called when ID verification is approved: the account starts being created without the user
    asking. Skipped when the provider needs details only the user can give (they get the form).
    """
    if required_fields():
        return None
    account = get_account(session, user)
    if account is None:
        account = SalaryAccount(
            user_id=user.id, provider=get_settings().payments_provider, status="pending"
        )
        session.add(account)
        session.flush()
    return account


def requeue_after_profile_update(session: Session, user: User) -> None:
    """The user fixed the profile the provider rejected: try opening the account again."""
    account = get_account(session, user)
    if account is None or account.status != "failed" or account.failure_code != PROFILE_INCOMPLETE:
        return
    account.status = "pending"
    account.failure_code = account.failure_message = None
    # A fresh customer record carries the corrected details (Paystack updates it by email).
    account.provider_customer_ref = account.provider_account_ref = None


async def start_queued(session: Session, user: User) -> None:
    """Sends a queued account to the provider. Never raises: GET /salary-account picks it up."""
    try:
        account = get_account(session, user)
        if account is None or not is_queued(account):
            return
        await provision(account, user, {})
        session.commit()
    except Exception as error:  # noqa: BLE001 - the account stays queued and is retried on read
        session.rollback()
        logger.warning("Salary account opening for a user failed: %s", type(error).__name__)


async def provision(account: SalaryAccount, user: User, fields: dict[str, str]) -> None:
    """
    One provisioning attempt. Ends active, pending (the provider is still working on it, or the
    call timed out after the customer was created) or failed.
    """
    account.attempts += 1
    account.status = "pending"
    # This attempt's start: the pending timeout counts from here, so a retry gets a full window.
    account.requested_at = datetime.now(UTC)
    missing = missing_profile(user)
    if missing:
        _fail(account, PROFILE_INCOMPLETE, _profile_message(missing))
        return
    session = object_session(account)
    from app.modules.demo import service as demo

    if demo.is_demo(user) and session is not None:
        # The demo account: PaySplit's own account, open at once. It looks like a real account (no
        # test badges); settings refuse the demo whenever real money can move.
        session.flush()
        _open_internally(session, account, user)
        return
    if get_settings().payments_provider == "internal" and session is not None:
        session.flush()  # the account needs its id for the ledger code
        _open_internally(session, account, user)
        return
    try:
        payments = provider()
        if not account.provider_customer_ref:
            account.provider_customer_ref = await payments.create_customer(
                str(user.id), user.first_name, user.last_name, user.email, user.phone_e164 or ""
            )
        account.is_test = (
            get_settings().paystack_mode == "test"
            if get_settings().payments_provider == "paystack"
            else True
        )
        _apply(
            account, await payments.create_dedicated_account(account.provider_customer_ref, fields)
        )
    except ProviderTimeout:
        # The outcome is unknown; with a customer ref, later reads ask the provider again.
        if not account.provider_customer_ref:
            _fail(account, "PROVIDER_TIMEOUT", "Our banking partner didn't respond. Try again.")
    except ProviderError as error:
        # Paystack's own reason, for the logs (emails removed); users see a plain message.
        logger.warning(
            "Salary account opening failed at the provider (attempt %s): %s",
            account.attempts,
            re.sub(r"\S+@\S+", "<email>", str(error))[:300],
        )
        reason = str(error).lower()
        if any(hint in reason for hint in PROFILE_ERROR_HINTS):
            _fail(account, PROFILE_INCOMPLETE, _profile_message([]))
            return
        _fail(
            account,
            "PROVIDER_UNAVAILABLE",
            "Our banking partner is unavailable. Try again shortly.",
        )


async def refresh_pending(account: SalaryAccount) -> None:
    """Ask the provider about an account still being opened. One still pending after
    SALARY_ACCOUNT_PENDING_TIMEOUT_HOURS fails, so the customer gets a retry instead of waiting
    forever; a late assignment is picked up again by that retry. Queued accounts (not yet sent to
    the provider, e.g. waiting for ID approval) never time out."""
    if account.status != "pending" or not (
        account.provider_account_ref or account.provider_customer_ref
    ):
        return
    try:
        result = await provider().get_dedicated_account(
            customer_ref=account.provider_customer_ref, account_ref=account.provider_account_ref
        )
    except ProviderError:
        result = None
    if result is not None:
        _apply(account, result)
    if account.status == "pending" and _pending_too_long(account):
        _fail(
            account,
            "PROVIDER_TIMEOUT",
            "Opening your salary account is taking longer than it should. Try again.",
        )


def _pending_too_long(account: SalaryAccount) -> bool:
    requested = account.requested_at
    if requested is None:
        return False
    if requested.tzinfo is None:
        requested = requested.replace(tzinfo=UTC)
    limit = timedelta(hours=get_settings().salary_account_pending_timeout_hours)
    return datetime.now(UTC) - requested > limit


# Presentation


def next_action(
    account: SalaryAccount | None, fields: list[dict[str, object]]
) -> dict[str, str] | None:
    if account is None:
        if fields:
            return {"code": "REQUEST_ACCOUNT", "message": "Add these details to open your account."}
        return {"code": "WAIT", "message": "We're setting up your salary account."}
    if account.status == "pending":
        return {"code": "WAIT", "message": "This usually takes a few minutes."}
    if account.status == "failed":
        if account.failure_code == PROFILE_INCOMPLETE:
            return {
                "code": "COMPLETE_PROFILE",
                "message": account.failure_message or _profile_message([]),
            }
        if account.attempts >= MAX_ATTEMPTS:
            return {
                "code": "CONTACT_SUPPORT",
                "message": "We couldn't open your account. Contact support and we'll sort it out.",
            }
        return {
            "code": "RETRY",
            "message": account.failure_message or "Something went wrong. Try again.",
        }
    if account.status == "suspended":
        return {
            "code": "CONTACT_SUPPORT",
            "message": "Payments into this account are on hold. Contact support to restore it.",
        }
    return None


def share_text(account: SalaryAccount) -> str | None:
    if account.status != "active":
        return None
    return (
        f"Please pay my salary into: Account name {account.account_name}, "
        f"Account number {account.account_number}, Bank {account.bank_name}"
    )


def today_for(user: User) -> date:
    zone = ZoneInfo(TIMEZONES.get(user.country_code or "", "UTC"))
    return datetime.now(zone).date()


def local_date(user: User, moment: datetime) -> date:
    """The calendar day `moment` falls on where the customer is."""
    zone = ZoneInfo(TIMEZONES.get(user.country_code or "", "UTC"))
    aware = moment if moment.tzinfo is not None else moment.replace(tzinfo=UTC)
    return aware.astimezone(zone).date()


def local_month(user: User | None, moment: datetime) -> str:
    """The pay cycle ("YYYY-MM") `moment` falls in, in the customer's own time zone: the same
    calendar the salary day is checked in. UTC when the customer isn't known."""
    if user is None:
        aware = moment if moment.tzinfo is not None else moment.replace(tzinfo=UTC)
        return aware.astimezone(UTC).strftime("%Y-%m")
    return local_date(user, moment).strftime("%Y-%m")


def payment_cycle(payment: SalaryPayment) -> str | None:
    """The pay cycle a salary payment counts towards (see `local_month`)."""
    moment = payment.confirmed_at or payment.received_at
    if moment is None:
        return None
    session = object_session(payment)
    user = session.get(User, payment.user_id) if session is not None else None
    return local_month(user, moment)


# Shown before and after a salary-day change: the day is only a forecast.
SCHEDULE_IMPACT_NOTE = (
    "This only changes when we expect your salary. Your split runs when the salary actually "
    "arrives, so an early or late payment is still split."
)


def schedule(session: Session, user: User) -> dict[str, object]:
    """The expected salary schedule. Always an estimate: only a confirmed salary moves money."""
    income = {
        "employer_name": user.employer_name,
        "monthly_salary_minor": user.monthly_salary_minor,
    }
    if user.expected_salary_day is None:
        return {
            **income,
            "expected_salary_day": None,
            "next_expected_salary_date": None,
            "next_expected_split_date": None,
            "cycle_status": None,
            "is_estimate": True,
            "impact_note": None,
        }
    last_confirmed = session.scalar(
        select(func.max(SalaryPayment.confirmed_at)).where(
            SalaryPayment.user_id == user.id, SalaryPayment.status == "confirmed"
        )
    )
    result = compute(
        today_for(user),
        user.expected_salary_day,
        last_confirmed,
        get_settings().salary_early_window_days,
    )
    return {
        **income,
        "expected_salary_day": user.expected_salary_day,
        "next_expected_salary_date": result.next_expected_salary_date.isoformat(),
        "next_expected_split_date": result.next_expected_split_date.isoformat(),
        "cycle_status": result.cycle_status,
        "is_estimate": True,
        "impact_note": SCHEDULE_IMPACT_NOTE,
    }


def account_out(session: Session, user: User, account: SalaryAccount | None) -> dict[str, object]:
    fields = required_fields() if account is None else []
    active = account is not None and account.status == "active"
    return {
        "status": account.status if account else "not_requested",
        "account_name": account.account_name if account and active else None,
        "account_number": account.account_number if account and active else None,
        "bank_name": account.bank_name if account and active else None,
        "required_fields": fields,
        "next_action": next_action(account, fields),
        "requested_at": account.requested_at if account else None,
        "provisioned_at": account.provisioned_at if account else None,
        "share_text": share_text(account) if account else None,
        "is_test": account.is_test if account else False,
        "balance_minor": balance_minor(session, account),
        "schedule": schedule(session, user),
    }
