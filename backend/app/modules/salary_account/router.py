"""Dedicated salary account routes (FR-07)."""

from fastapi import APIRouter, Depends, Header, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_financial_action
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.audit.service import record
from app.modules.salary_account import service
from app.modules.salary_account.models import SalaryAccount
from app.modules.salary_account.schemas import SalaryAccountOut, SalaryAccountRequest
from app.modules.users.eligibility import Action
from app.modules.users.models import User

# Future salary-account endpoints must use require_capability(Action.view_salary_account).
RESTRICTED_ROUTES = {"salary_account": Action.view_salary_account}

router = APIRouter(prefix="/salary-account", tags=["salary-account"])
eligible = require_financial_action(Action.request_salary_account)


def _out(session: Session, user: User, account: SalaryAccount | None) -> SalaryAccountOut:
    return SalaryAccountOut.model_validate(service.account_out(session, user, account))


async def _open(session: Session, user: User, fields: dict[str, str]) -> SalaryAccount:
    """Create the account row and make the first provisioning attempt."""
    account = SalaryAccount(user_id=user.id, provider=get_settings().payments_provider)
    session.add(account)
    try:
        session.flush()
    except IntegrityError:
        # Another request opened it first; use that one.
        session.rollback()
        existing = service.get_account(session, user)
        assert existing is not None
        return existing
    await service.provision(account, user, fields)
    record(session, "salary_account.requested", user.id, metadata={"status": account.status})
    session.commit()
    return account


@router.get("", response_model=SalaryAccountOut)
async def get_account(
    user: User = Depends(eligible), session: Session = Depends(get_db)
) -> SalaryAccountOut:
    account = service.get_account(session, user)
    if account is None and not service.required_fields():
        # Nothing to ask the user for: opening starts by itself once they're eligible.
        account = await _open(session, user, {})
    elif account is not None and service.is_queued(account):
        # Queued at ID approval but not sent yet (e.g. the provider was down then): send it now.
        await service.provision(account, user, {})
        session.commit()
    elif account is not None and account.status == "pending":
        await service.refresh_pending(account)
        session.commit()
    return _out(session, user, account)


@router.post("", response_model=SalaryAccountOut, status_code=status.HTTP_201_CREATED)
async def request_account(
    data: SalaryAccountRequest,
    user: User = Depends(eligible),
    session: Session = Depends(get_db),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=128),
) -> SalaryAccountOut:
    # One account per user, so a repeated request (same key or not) returns the same account.
    existing = service.get_account(session, user)
    if existing and existing.status == "active":
        raise AppError("SALARY_ACCOUNT_EXISTS", "Your salary account already exists.", 409)
    if existing:
        return _out(session, user, existing)
    fields = service.check_fields(data.fields)
    return _out(session, user, await _open(session, user, fields))


@router.post("/retry", response_model=SalaryAccountOut)
async def retry_account(
    data: SalaryAccountRequest | None = None,
    user: User = Depends(eligible),
    session: Session = Depends(get_db),
) -> SalaryAccountOut:
    limiter.check(f"salary-account-retry:{user.id}", 5, 600)
    account = service.get_account(session, user)
    if account is None:
        raise AppError("NOT_FOUND", "You haven't requested a salary account yet.", 404)
    if account.status != "failed":
        raise AppError(
            "SALARY_ACCOUNT_NOT_RETRYABLE", "Your salary account doesn't need a retry.", 409
        )
    if account.attempts >= service.MAX_ATTEMPTS:
        raise AppError(
            "SALARY_ACCOUNT_RETRY_LIMIT",
            "We couldn't open your account. Contact support and we'll sort it out.",
            409,
        )
    fields = service.check_fields(data.fields if data else {})
    await service.provision(account, user, fields)
    record(
        session,
        "salary_account.retried",
        user.id,
        metadata={"status": account.status, "attempt": account.attempts},
    )
    session.commit()
    return _out(session, user, account)
