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
from app.core.security import hash_password, verify_password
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
    with its email unverified, so the sign-in continues at the email-code step (000000). An
    existing account at the demo email takes the demo password."""
    settings = get_settings()
    if not is_demo_email(email) or password != settings.demo_account_password:
        return
    address = settings.demo_account_email.strip().lower()
    existing = session.scalar(select(User).where(User.email == address))
    if existing is not None:
        # The demo email belongs to the demo: if it was registered some other way, or the demo
        # password was changed, the configured password is the one that works.
        if not verify_password(password, existing.password_hash):
            existing.password_hash = hash_password(password)
            session.flush()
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
        # Splits straight away, every time: the point of paying a test salary is to see it split.
        trigger="demo",
    )
    return payment


def _current(session: Session) -> User | None:
    address = get_settings().demo_account_email.strip().lower()
    return session.scalar(select(User).where(User.email == address))


def status(session: Session) -> dict[str, object]:
    """What the admin Settings page shows about the demo account. No account numbers."""
    from app.modules.salary_account.service import get_account

    settings = get_settings()
    user = _current(session) if enabled() else None
    account = get_account(session, user) if user is not None else None
    return {
        "enabled": enabled(),
        "email": settings.demo_account_email.strip().lower(),
        "account": None
        if user is None
        else {
            "created_at": user.created_at,
            "email_verified": user.email_verified_at is not None,
            "kyc_status": user.kyc_status,
            "salary_account_status": account.status if account else None,
        },
    }


def reset(session: Session) -> bool:
    """Starts the demo over: the current demo user is retired (closed, signed out everywhere, its
    salary account closed and rules paused, and its email freed), so the next sign-in with the demo
    email and password creates a brand-new account at the start of onboarding. Its records stay,
    under the retired address, because ledger and audit history is never deleted. The caller
    commits. False when there was no demo account to reset."""
    from sqlalchemy import update

    from app.modules.auth.service import sign_out_other_devices
    from app.modules.salary_account.models import SalaryAccount
    from app.modules.split_rules.models import SplitRule

    if not enabled():
        raise AppError("DEMO_DISABLED", "The demo account is turned off on this server.", 409)
    user = _current(session)
    if user is None:
        return False
    user.email = f"demo-reset-{uuid4().hex[:12]}@example.com"
    user.status = "closed"
    sign_out_other_devices(session, user, None)
    session.execute(
        update(SalaryAccount).where(SalaryAccount.user_id == user.id).values(status="closed")
    )
    session.execute(
        update(SplitRule)
        .where(SplitRule.user_id == user.id, SplitRule.status == "active")
        .values(status="paused")
    )
    session.flush()
    return True
