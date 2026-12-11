"""Closing the account (FR-25): what blocks it, what's left in it, and closing it."""

from uuid import uuid4

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import utc_now
from app.modules.audit.service import record
from app.modules.auth.service import sign_out_other_devices
from app.modules.notifications.service import notify
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryAccount
from app.modules.split_rules.models import SplitRule
from app.modules.splits.models import SplitExecution
from app.modules.transactions.models import Transaction
from app.modules.users.models import AccountClosureRequest, User
from app.modules.wallets import service as wallet_service
from app.modules.wallets.models import Wallet

REASON_CODES = ("not_using", "switching", "fees_or_limits", "privacy", "other")
IN_FLIGHT_STATUSES = ("pending", "processing", "retrying")

CONSEQUENCES = (
    "You won't be able to sign in.",
    "Your salary account will stop accepting payments.",
    "Your split rules will stop and no more money will be split or sent.",
    "We'll stop sending you notifications, apart from messages about the closure.",
)


def pending_request(session: Session, user: User) -> AccountClosureRequest | None:
    return session.scalar(
        select(AccountClosureRequest).where(
            AccountClosureRequest.user_id == user.id, AccountClosureRequest.status == "pending"
        )
    )


def blockers(session: Session, user: User) -> list[dict[str, object]]:
    """Things that must settle first. They clear on their own; nothing is the person's fault."""
    found: list[dict[str, object]] = []
    in_flight = session.scalar(
        select(Transaction.id)
        .where(Transaction.user_id == user.id, Transaction.status.in_(IN_FLIGHT_STATUSES))
        .limit(1)
    )
    if in_flight is not None:
        found.append(
            {
                "code": "TRANSFERS_IN_PROGRESS",
                "message": "Some transfers are still in progress. Wait for them to finish.",
                "link": {"kind": "transactions", "id": None},
            }
        )
    splitting = session.scalar(
        select(SplitExecution.id)
        .where(SplitExecution.user_id == user.id, SplitExecution.status == "processing")
        .limit(1)
    )
    if splitting is not None:
        found.append(
            {
                "code": "SPLIT_IN_PROGRESS",
                "message": "A split is still running. Wait for it to finish.",
                "link": {"kind": "splits", "id": str(splitting)},
            }
        )
    return found


def balances(session: Session, user: User) -> dict[str, object]:
    account = session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    salary_minor = salary_service.balance_minor(session, account) or 0
    wallets = []
    for wallet in session.scalars(
        select(Wallet).where(Wallet.user_id == user.id).order_by(Wallet.created_at, Wallet.id)
    ):
        amount = wallet_service.balance(session, wallet)
        # Archived wallets only matter while they still hold money.
        if wallet.archived_at is None or amount:
            wallets.append({"id": str(wallet.id), "name": wallet.name, "balance_minor": amount})
    return {
        "salary_account_minor": salary_minor,
        "wallets_total_minor": sum(int(str(row["balance_minor"])) for row in wallets),
        "wallets": wallets,
    }


def _total(money: dict[str, object]) -> int:
    return int(str(money["salary_account_minor"])) + int(str(money["wallets_total_minor"]))


def request_out(request: AccountClosureRequest) -> dict[str, object]:
    return {
        "id": str(request.id),
        "status": request.status,
        "requested_at": request.requested_at,
        "reason_code": request.reason_code,
    }


def overview(session: Session, user: User) -> dict[str, object]:
    pending = pending_request(session, user)
    found = blockers(session, user)
    money = balances(session, user)
    requires_support = _total(money) > 0
    years = get_settings().record_retention_years
    return {
        "state": "closing" if pending else "open",
        "can_close_now": pending is None and not found and not requires_support,
        "requires_support": requires_support,
        "blockers": found,
        "balances": money,
        "consequences": list(CONSEQUENCES),
        "retention_note": (
            f"We keep records of your transactions for {years} years, as the law requires. "
            "They aren't used for anything else."
        ),
        "request": request_out(pending) if pending else None,
    }


def request_closure(
    session: Session,
    user: User,
    reason_code: str,
    reason_text: str | None,
    idempotency_key: str,
    ip: str,
) -> dict[str, object]:
    """
    Closes at once when nothing is left in PaySplit; otherwise records a request that support
    completes after paying out the balance. Retrying with the same key returns the first answer.
    """
    key = f"{user.id}:{idempotency_key}"
    earlier = replay(session, user, idempotency_key)
    if earlier is not None:
        return earlier
    if pending_request(session, user) is not None:
        raise AppError(
            "CLOSURE_ALREADY_REQUESTED", "You've already asked to close your account.", 409
        )
    found = blockers(session, user)
    if found:
        raise AppError(
            "CLOSURE_BLOCKED",
            "Your account can't be closed yet.",
            409,
            details={"blockers": found},
        )
    total = _total(balances(session, user))
    request = AccountClosureRequest(
        id=uuid4(),
        user_id=user.id,
        status="pending",
        reason_code=reason_code,
        reason_text=reason_text,
        idempotency_key=key,
        balance_minor=total,
        requested_at=utc_now(),
    )
    session.add(request)
    try:
        session.flush()
    except IntegrityError:
        raise AppError(
            "CLOSURE_ALREADY_REQUESTED", "You've already asked to close your account.", 409
        ) from None
    record(
        session,
        "account.closure_requested",
        user.id,
        ip,
        {"reason_code": reason_code, "requires_support": total > 0},
    )
    if total == 0:
        close(session, user, request, ip)
    else:
        notify(
            session,
            user,
            "account_closure",
            f"account_closure:requested:{request.id}",
            {"status": "We're closing your account. Support will contact you about your balance."},
        )
    return _result(request)


def replay(session: Session, user: User, idempotency_key: str) -> dict[str, object] | None:
    """The answer already given to this key, if the request was made before."""
    earlier = session.scalar(
        select(AccountClosureRequest).where(
            AccountClosureRequest.idempotency_key == f"{user.id}:{idempotency_key}"
        )
    )
    return _result(earlier) if earlier is not None else None


def _result(request: AccountClosureRequest) -> dict[str, object]:
    if request.status == "completed":
        return {"state": "closed"}
    if request.status == "pending":
        return {"state": "closing", "request": request_out(request)}
    raise AppError(
        "CLOSURE_ALREADY_REQUESTED", "This request was already used and then cancelled.", 409
    )


def close(session: Session, user: User, request: AccountClosureRequest, ip: str | None) -> None:
    """Closes the account now. Also what support runs once a pending request's balance is paid."""
    now = utc_now()
    request.status, request.resolved_at = "completed", now
    user.status = "closed"
    sign_out_other_devices(session, user, None)  # every device, this one too
    session.execute(
        update(SalaryAccount).where(SalaryAccount.user_id == user.id).values(status="closed")
    )
    session.execute(
        update(SplitRule)
        .where(SplitRule.user_id == user.id, SplitRule.status == "active")
        .values(status="paused")
    )
    record(session, "account.closed", user.id, ip, {"request_id": str(request.id)})
    notify(
        session,
        user,
        "account_closure",
        f"account_closure:closed:{request.id}",
        {"status": "Your PaySplit account is closed."},
    )


def cancel(session: Session, user: User, ip: str) -> None:
    request = pending_request(session, user)
    if request is None:
        raise AppError("CLOSURE_NOT_FOUND", "There's no closure request to withdraw.", 404)
    request.status, request.resolved_at = "cancelled", utc_now()
    record(session, "account.closure_cancelled", user.id, ip, {"request_id": str(request.id)})
