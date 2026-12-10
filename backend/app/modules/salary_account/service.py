"""Dedicated salary account provisioning (FR-07) and the expected salary schedule (FR-08)."""

import logging
import re
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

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


def provider() -> PaymentsProvider:
    name = get_settings().payments_provider
    if name == "fake":
        return _fake
    if name == "paystack":
        return PaystackProvider()
    raise ProviderNotConfigured(f"Payments provider {name} is not available")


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
        account.status = "active"
        account.account_number = result.account_number
        account.account_name = result.account_name
        account.bank_name = result.bank_name
        account.bank_code = result.bank_code
        account.provisioned_at = datetime.now(UTC)
        account.failure_code = account.failure_message = None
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
    missing = missing_profile(user)
    if missing:
        _fail(account, PROFILE_INCOMPLETE, _profile_message(missing))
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
    """Ask the provider about an account still being opened."""
    if account.status != "pending" or not (
        account.provider_account_ref or account.provider_customer_ref
    ):
        return
    try:
        result = await provider().get_dedicated_account(
            customer_ref=account.provider_customer_ref, account_ref=account.provider_account_ref
        )
    except ProviderError:
        return
    _apply(account, result)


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


def schedule(session: Session, user: User) -> dict[str, object]:
    """The expected salary schedule. Always an estimate: only a confirmed salary moves money."""
    if user.expected_salary_day is None:
        return {
            "expected_salary_day": None,
            "next_expected_salary_date": None,
            "next_expected_split_date": None,
            "cycle_status": None,
            "is_estimate": True,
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
        "expected_salary_day": user.expected_salary_day,
        "next_expected_salary_date": result.next_expected_salary_date.isoformat(),
        "next_expected_split_date": result.next_expected_split_date.isoformat(),
        "cycle_status": result.cycle_status,
        "is_estimate": True,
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
        "schedule": schedule(session, user),
    }
