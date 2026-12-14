"""The demo account, for practice and demos (DEMO_ACCOUNT_ENABLED; off by default).

One account, named by DEMO_ACCOUNT_EMAIL and DEMO_ACCOUNT_PASSWORD, walks the whole customer
journey without outside services:

- Signing in with that email and password creates it the first time (email not yet verified).
- Its email code is always 000000, and nothing is ever emailed to it (the address may be real).
- Its ID check is approved as soon as it is started (no Didit session).
- Its salary account is PaySplit's own internal account, open at once (no Paystack call).
- It can pay itself a test salary from the app (`pay_salary`), which arrives like any salary
  credit: recorded, booked in the ledger and split by the usual rules.

Settings refuse the demo account while real money can move (PAYSTACK_MODE=live or
PAYOUTS_MODE=provider), so none of this can touch real funds.
"""

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import hash_password
from app.integrations.kyc.base import NormalizedDecision
from app.modules.users.models import User

DEMO_CODE = "000000"
DEMO_PROVIDER = "demo"
DEMO_EMPLOYER = "Demo Employer Ltd"


def enabled() -> bool:
    return get_settings().demo_account_enabled


def is_demo_email(email: str | None) -> bool:
    return (
        enabled()
        and bool(email)
        and str(email).strip().lower() == get_settings().demo_account_email.strip().lower()
    )


def is_demo(user: User | None) -> bool:
    return user is not None and is_demo_email(user.email)


def code_for(user: User) -> str | None:
    """The demo account's fixed email code; None for everyone else."""
    return DEMO_CODE if is_demo(user) else None


def ensure_account(session: Session, email: str, password: str) -> None:
    """Creates the demo account on its first sign-in with the demo email and password. It starts
    with its email unverified, so the sign-in continues at the email-code step (000000)."""
    settings = get_settings()
    if not is_demo_email(email) or password != settings.demo_account_password:
        return
    address = settings.demo_account_email.strip().lower()
    if session.scalar(select(User.id).where(User.email == address)) is not None:
        return
    session.add(
        User(
            email=address,
            first_name="Test",
            last_name="User",
            password_hash=hash_password(settings.demo_account_password),
        )
    )
    session.flush()


def approved_decision() -> NormalizedDecision:
    """What the demo account's ID check returns: approved, ID and liveness passed."""
    return NormalizedDecision(
        "Approved", "passed", "passed", "unknown", None, None, datetime.now(UTC)
    )


def pay_salary(session: Session, user: User, amount_minor: int):  # type: ignore[no-untyped-def]
    """Pays the demo account a test salary into its salary account. The caller commits."""
    from app.modules.salary_account import inbound
    from app.modules.salary_account.service import get_account

    if not is_demo(user):
        raise AppError("NOT_FOUND", "Not found.", 404)
    limit = get_settings().payin_max_minor
    if amount_minor <= 0 or amount_minor > limit:
        raise AppError(
            "VALIDATION_ERROR",
            "Enter an amount above zero and within the test limit.",
            422,
            {"amount_minor": "Enter an amount above zero and within the test limit."},
        )
    account = get_account(session, user)
    if account is None or account.status != "active":
        raise AppError("SALARY_ACCOUNT_NOT_ACTIVE", "Open your salary account first.", 409)
    payment, _ = inbound.ingest(
        session,
        account,
        inbound.InboundCredit(
            provider=DEMO_PROVIDER,
            reference=f"demo-{uuid4().hex}",
            amount_minor=amount_minor,
            sender_name=DEMO_EMPLOYER,
            narration="Salary",
            paid_at=datetime.now(UTC),
        ),
    )
    return payment
