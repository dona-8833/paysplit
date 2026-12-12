"""Test salary pay-ins started from the admin console (FR-32).

A run asks for a salary of a set amount to be paid into a user's salary account, in test mode only:
- Paystack test mode ("demo_bank"): the console shows payment instructions for Paystack's demo bank;
  the credit arrives by webhook, is re-verified with Paystack, and is matched back to the run.
- Internal or fake payments ("provider_api"): the credit is booked at once, through the same path.
Either way the money is recorded like any salary (salary_account.inbound) and split automatically,
once per pay cycle, with trigger "admin". Live money is never involved: PAYINS_DISABLED.

The full account number appears only in a waiting run's instructions, never in logs or audit rows.
"""

import hashlib
import json
import secrets
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.modules.admin.common import aware, record, utc_now
from app.modules.admin.models import Admin, PayinRun
from app.modules.kyc.models import WebhookEvent
from app.modules.salary_account import inbound
from app.modules.salary_account.models import SalaryAccount, SalaryPayment
from app.modules.split_rules import service as rules
from app.modules.split_rules.models import SplitRule
from app.modules.split_rules.readiness import execute_denial, reasons_for
from app.modules.splits import engine
from app.modules.splits import service as splits_service
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.transactions.models import Transaction
from app.modules.users.models import User

TERMINAL_RUN_STATUSES = {"cancelled", "expired", "failed"}
OVERALL_LABELS = {
    "awaiting_payment": "Awaiting payment",
    "payment_received": "Payment received",
    "confirmed_split_starting": "Confirmed, split starting",
    "split_in_progress": "Split in progress",
    "transfers_pending": "Transfers pending",
    "completed": "Completed",
    "partially_completed": "Partially completed",
    "split_failed": "Split failed",
    "confirmed_not_split": "Confirmed, not split",
    "expired": "Expired",
    "cancelled": "Cancelled",
    "failed": "Failed",
}
ACTIVE_OVERALL = {
    "awaiting_payment",
    "payment_received",
    "confirmed_split_starting",
    "split_in_progress",
    "transfers_pending",
}
EXECUTION_LABELS = {
    "processing": "Processing",
    "pending": "Transfers pending",
    "successful": "Completed",
    "partially_completed": "Partially completed",
    "failed": "Failed",
}
ALLOCATION_LABELS = {
    "successful": "Successful",
    "pending": "Pending",
    "failed": "Failed",
    "skipped": "Skipped",
}


# --- Environment -------------------------------------------------------------------------------


def environment() -> dict[str, str]:
    settings = get_settings()
    provider = settings.payments_provider
    if provider == "paystack":
        mode = settings.paystack_mode
        label = "Paystack test mode" if mode == "test" else "Paystack live"
    elif provider in {"fake", "internal"}:
        mode, label = "test", "Internal test ledger"
    else:
        mode, label = "live", provider.title()
    return {"payments_provider": provider, "mode": mode, "label": label}


def method() -> str:
    return "demo_bank" if get_settings().payments_provider == "paystack" else "provider_api"


def payins_available() -> bool:
    return get_settings().payins_enabled and environment()["mode"] == "test"


# --- Eligibility -------------------------------------------------------------------------------


def salary_account(session: Session, user_id: UUID) -> SalaryAccount | None:
    return session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user_id))


def open_run(session: Session, user_id: UUID) -> PayinRun | None:
    expire_stale(session, user_id)
    return session.scalar(
        select(PayinRun)
        .where(PayinRun.user_id == user_id, PayinRun.status == "awaiting_payment")
        .limit(1)
    )


def eligibility(session: Session, user: User) -> dict[str, object]:
    reason: tuple[str, str] | None = None
    account = salary_account(session, user.id)
    if not payins_available():
        reason = ("PAYINS_DISABLED", "Test pay-ins are off, or payments aren't in test mode.")
    elif user.status != "active":
        reason = ("ACCOUNT_NOT_ACTIVE", "This account isn't active.")
    elif user.email_verified_at is None:
        reason = ("EMAIL_NOT_VERIFIED", "The user hasn't verified their email.")
    elif user.kyc_status != "approved":
        reason = ("KYC_NOT_APPROVED", "The user's identity isn't verified yet.")
    elif account is None or account.status != "active":
        reason = ("NO_SALARY_ACCOUNT", "The user doesn't have an active salary account.")
    elif open_run(session, user.id) is not None:
        reason = ("PAYIN_IN_PROGRESS", "A test pay-in for this user is already waiting for money.")
    if reason is None:
        return {"eligible": True, "reason_code": None, "reason": None}
    return {"eligible": False, "reason_code": reason[0], "reason": reason[1]}


def masked(number: str | None) -> str:
    return f"******{number[-4:]}" if number else "—"


def _month_label(cycle: str) -> str:
    return datetime.strptime(cycle, "%Y-%m").strftime("%B %Y")


def current_cycle() -> str:
    return utc_now().strftime("%Y-%m")


# --- Review and estimate -----------------------------------------------------------------------


def _user(session: Session, user_id: str | UUID) -> User:
    try:
        user = session.get(User, UUID(str(user_id)))
    except ValueError:
        user = None
    if user is None:
        raise AppError("NOT_FOUND", "User not found.", 404)
    return user


def review(session: Session, user_id: str) -> dict[str, object]:
    user = _user(session, user_id)
    account = salary_account(session, user.id)
    active = rules.active_rules(session, user.id)
    denial = execute_denial(session, user)
    rule_rows = []
    not_ready = False
    for rule in active:
        found = rules.resolve_destination(
            session, user.id, rule.destination_type, rule.destination_id
        )
        reasons = reasons_for(rule, found, denial)
        not_ready = not_ready or bool(reasons)
        rule_rows.append(
            {
                "id": str(rule.id),
                "name": rule.name,
                "destination": {
                    "type": rule.destination_type,
                    "name": found.name if found else "Removed destination",
                    "category": found.category if found else "other",
                    "masked_account": found.masked_account if found else None,
                },
                "method": rule.method,
                "fixed_amount_minor": rule.fixed_amount_minor,
                "percentage_bp": rule.percentage_bp,
                "priority": rule.priority,
                "readiness": {
                    "can_execute": not reasons,
                    "reasons": [{"code": r.code, "message": r.message} for r in reasons],
                },
            }
        )
    warnings = []
    cycle = current_cycle()
    if splits_service.cycle_already_split(session, user.id, cycle):
        warnings.append(
            {
                "code": "CYCLE_ALREADY_SPLIT",
                "message": (
                    f"This user's {_month_label(cycle)} salary was already split, so a pay-in now "
                    "won't split automatically. You can split it from the run page."
                ),
            }
        )
    if not active:
        warnings.append(
            {
                "code": "NO_ACTIVE_RULES",
                "message": "The user has no active split rules, so nothing will be split.",
            }
        )
    elif not_ready:
        warnings.append(
            {
                "code": "RULES_NOT_READY",
                "message": "Some rules can't move money right now. They'll be skipped.",
            }
        )
    settings = get_settings()
    return {
        "user": {
            "id": str(user.id),
            "full_name": f"{user.first_name} {user.last_name}".strip(),
            "email": user.email,
        },
        "eligibility": eligibility(session, user),
        "salary_account": {
            "account_name": account.account_name if account else "No salary account",
            "account_number_masked": masked(account.account_number if account else None),
            "bank_name": (account.bank_name if account else None) or "—",
            "is_test": bool(account and account.is_test),
        },
        "active_rules": rule_rows,
        "warnings": warnings,
        "method": method(),
        "limits": {"min_minor": settings.payin_min_minor, "max_minor": settings.payin_max_minor},
    }


def check_amount(amount_minor: int) -> None:
    settings = get_settings()
    if not settings.payin_min_minor <= amount_minor <= settings.payin_max_minor:
        message = (
            f"Enter an amount from ₦{settings.payin_min_minor // 100:,} "
            f"to ₦{settings.payin_max_minor // 100:,}."
        )
        raise AppError("AMOUNT_OUT_OF_RANGE", message, 422, fields={"amount_minor": message})


def _destination(destination: object) -> dict[str, object]:
    return {
        "type": getattr(destination, "type"),
        "id": str(getattr(destination, "id")),
        "name": getattr(destination, "name"),
        "category": getattr(destination, "category"),
        "masked_account": getattr(destination, "masked_account"),
        "archived": getattr(destination, "archived"),
    }


def preview(session: Session, user_id: str, amount_minor: int) -> dict[str, object]:
    """What the split would do if this amount arrived now. An estimate: nothing is reserved."""
    user = _user(session, user_id)
    check_amount(amount_minor)
    account = salary_account(session, user.id)
    payments = engine.unsplit_payments(session, user.id)
    incoming = SalaryPayment(
        user_id=user.id, amount_minor=amount_minor, status="confirmed", confirmed_at=utc_now()
    )
    balance = (
        engine.salary_ledger(session, account).balance_minor
        if account is not None and account.status == "active"
        else 0
    )
    plan = engine.make_plan(
        session,
        user,
        [*payments, incoming],
        rules.active_rules(session, user.id),
        balance + amount_minor,
    )
    note = "An estimate. The split uses the rules and balances at the time the money arrives."
    if splits_service.cycle_already_split(session, user.id, current_cycle()):
        note = (
            "This month was already split, so this pay-in won't split automatically. "
            "The figures show what Split now would do."
        )
    if payments:
        note += " Earlier unsplit salary is included."
    return {
        "amount_minor": amount_minor,
        "allocations": [
            {
                "position": a.position,
                "rule_id": str(a.rule.id),
                "rule_name": a.rule.name,
                "destination": _destination(a.destination),
                "method": a.rule.method,
                "value": rules.rule_value(a.rule),
                "priority": a.rule.priority,
                "requested_minor": a.requested_minor,
                "expected_outcome": a.outcome,
                "reason_code": a.reason_code,
                "reason_message": a.reason_message,
            }
            for a in plan.allocations
        ],
        "expected_allocated_minor": plan.allocated_minor,
        "expected_remaining_minor": plan.remaining_minor,
        "is_estimate": True,
        "note": note,
    }


# --- Runs --------------------------------------------------------------------------------------


def expire_stale(session: Session, user_id: UUID | None = None) -> None:
    query = select(PayinRun).where(PayinRun.status == "awaiting_payment")
    if user_id is not None:
        query = query.where(PayinRun.user_id == user_id)
    now = utc_now()
    for run in session.scalars(query).all():
        if aware(run.expires_at) <= now:
            run.status = "expired"
            run.closed_at = run.expires_at
            run.updated_at = now
    session.flush()


def _request_hash(user_id: str, amount_minor: int, note: str | None) -> str:
    material = json.dumps({"u": user_id, "a": amount_minor, "n": note or ""}, sort_keys=True)
    return hashlib.sha256(material.encode()).hexdigest()


def _narration() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "PSPAY" + "".join(secrets.choice(alphabet) for _ in range(6))


def start(
    session: Session,
    admin: Admin,
    user_id: str,
    amount_minor: int,
    note: str | None,
    idempotency_key: str | None,
    ip: str,
) -> PayinRun:
    if not idempotency_key or len(idempotency_key) > 100:
        raise AppError("IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header.", 400)
    key = f"{admin.id}:{idempotency_key}"
    request_hash = _request_hash(user_id, amount_minor, note)
    existing = session.scalar(select(PayinRun).where(PayinRun.idempotency_key == key))
    if existing is not None:
        if existing.request_hash != request_hash:
            raise AppError(
                "IDEMPOTENCY_KEY_REUSED", "This key was used for a different pay-in.", 409
            )
        return existing
    user = _user(session, user_id)
    if not payins_available():
        raise AppError(
            "PAYINS_DISABLED", "Test pay-ins are off, or payments aren't in test mode.", 409
        )
    check_amount(amount_minor)
    allowed = eligibility(session, user)
    if not allowed["eligible"]:
        code = str(allowed["reason_code"])
        raise AppError(
            "PAYIN_IN_PROGRESS" if code == "PAYIN_IN_PROGRESS" else "USER_NOT_ELIGIBLE",
            str(allowed["reason"]),
            409,
            details={"reason_code": code},
        )
    now = utc_now()
    run_method = method()
    run_id = uuid4()
    run = PayinRun(
        id=run_id,
        reference=f"PS-PAY-{run_id.hex[:12].upper()}",
        user_id=user.id,
        admin_id=admin.id,
        method=run_method,
        amount_submitted_minor=amount_minor,
        note=(note or "").strip() or None,
        narration=_narration(),
        status="awaiting_payment",
        idempotency_key=key,
        request_hash=request_hash,
        expires_at=now + timedelta(hours=get_settings().payin_expiry_hours),
        created_at=now,
        updated_at=now,
    )
    session.add(run)
    session.flush()
    record(
        session,
        "admin.payin_started",
        admin.id,
        ip,
        target_type="payin_run",
        target_id=run.id,
        metadata={"user_id": str(user.id), "amount_minor": amount_minor, "method": run_method},
    )
    if run_method == "provider_api":
        account = salary_account(session, user.id)
        assert account is not None
        inbound.ingest(
            session,
            account,
            inbound.InboundCredit(
                provider=get_settings().payments_provider,
                reference=f"test-payin:{run.id}",
                amount_minor=amount_minor,
                sender_name="PaySplit (test)",
                narration=run.narration,
            ),
        )
    session.flush()
    return run


def get_run(session: Session, run_id: str | UUID) -> PayinRun:
    try:
        run = session.get(PayinRun, UUID(str(run_id)))
    except ValueError:
        run = None
    if run is None:
        raise AppError("NOT_FOUND", "Pay-in not found.", 404)
    if run.status == "awaiting_payment" and aware(run.expires_at) <= utc_now():
        expire_stale(session, run.user_id)
    return run


def _payment(session: Session, run: PayinRun) -> SalaryPayment | None:
    return session.get(SalaryPayment, run.salary_payment_id) if run.salary_payment_id else None


def _execution(session: Session, payment: SalaryPayment | None) -> SplitExecution | None:
    if payment is None or payment.split_execution_id is None:
        return None
    return session.get(SplitExecution, payment.split_execution_id)


def overall_status(
    run: PayinRun, payment: SalaryPayment | None, execution: SplitExecution | None
) -> str:
    if run.status in TERMINAL_RUN_STATUSES:
        return run.status
    if payment is None:
        return "awaiting_payment" if run.status == "awaiting_payment" else "payment_received"
    if payment.status != "confirmed":
        return "payment_received"
    if execution is None:
        if payment.auto_split_skipped_reason or payment.split_status != "unsplit":
            return "confirmed_not_split"
        return "confirmed_split_starting"
    return {
        "processing": "split_in_progress",
        "pending": "transfers_pending",
        "successful": "completed",
        "partially_completed": "partially_completed",
        "failed": "split_failed",
    }.get(execution.status, "split_in_progress")


def run_overall(session: Session, run: PayinRun) -> str:
    payment = _payment(session, run)
    return overall_status(run, payment, _execution(session, payment))


def close_if_finished(session: Session, run: PayinRun) -> None:
    if run.closed_at is None and run_overall(session, run) not in ACTIVE_OVERALL:
        run.closed_at = utc_now()
        run.updated_at = utc_now()


def _people(session: Session, run: PayinRun) -> tuple[dict[str, str], dict[str, str]]:
    user = session.get(User, run.user_id)
    admin = session.get(Admin, run.admin_id)
    return (
        {
            "id": str(run.user_id),
            "full_name": f"{user.first_name} {user.last_name}".strip() if user else "Unknown",
        },
        {
            "id": str(run.admin_id),
            "full_name": f"{admin.first_name} {admin.last_name}".strip() if admin else "Unknown",
        },
    )


def iso(value: datetime | None) -> str | None:
    return aware(value).isoformat() if value is not None else None


def summary(session: Session, run: PayinRun) -> dict[str, object]:
    payment = _payment(session, run)
    overall = overall_status(run, payment, _execution(session, payment))
    user, admin = _people(session, run)
    return {
        "id": str(run.id),
        "reference": run.reference,
        "user": user,
        "admin": admin,
        "method": run.method,
        "amount_submitted_minor": run.amount_submitted_minor,
        "amount_confirmed_minor": payment.amount_minor if payment else None,
        "overall_status": overall,
        "overall_status_label": OVERALL_LABELS[overall],
        "created_at": iso(run.created_at),
        "closed_at": iso(run.closed_at),
    }


def skipped_message(payment: SalaryPayment) -> str | None:
    reason = payment.auto_split_skipped_reason
    if reason is None:
        return None
    cycle = splits_service.pay_cycle(payment)
    return {
        "CYCLE_ALREADY_SPLIT": (
            f"This user's {_month_label(cycle)} salary was already split, so this payment "
            "wasn't split automatically."
        ),
        "NO_ACTIVE_RULES": "The user has no active split rules, so nothing was split.",
        "NOT_ELIGIBLE": "The user's account can't split salary right now.",
        "INSUFFICIENT_FUNDS": (
            "The salary balance didn't cover all of the user's active rules, so nothing was split."
        ),
        "NOTHING_TO_SPLIT": "None of the user's active rules could move money.",
        "BEFORE_SALARY_DAY": "This arrived before the user's salary day, so it waits for Run Now.",
    }.get(reason, f"The automatic split didn't run ({reason}).")


def allocations_out(session: Session, execution: SplitExecution) -> list[dict[str, object]]:
    rows = session.scalars(
        select(SplitAllocation)
        .where(SplitAllocation.execution_id == execution.id)
        .order_by(SplitAllocation.position)
    ).all()
    out: list[dict[str, object]] = []
    for row in rows:
        rule = session.get(SplitRule, row.rule_id) if row.rule_id else None
        current = rules.resolve_destination(
            session, execution.user_id, row.destination_type, row.destination_id
        )
        transaction = session.scalar(
            select(Transaction).where(Transaction.split_allocation_id == row.id).limit(1)
        )
        out.append(
            {
                "position": row.position,
                "priority": row.priority,
                "rule_id": str(row.rule_id) if row.rule_id else None,
                "rule_name": row.rule_name,
                "rule_deleted": rule is None or rule.deleted_at is not None,
                "destination": {
                    "type": row.destination_type,
                    "id": str(row.destination_id),
                    "name": row.destination_name,
                    "category": row.destination_category,
                    "masked_account": row.destination_masked,
                    "archived": current is None or current.archived,
                },
                "method": row.method,
                "value": row.value,
                "requested_minor": row.requested_minor,
                "allocated_minor": row.actual_minor,
                "actual_minor": row.actual_minor,
                "available_before_minor": row.available_before_minor,
                "status": row.status,
                "status_label": ALLOCATION_LABELS.get(row.status, row.status.title()),
                "reason_code": row.reason_code,
                "reason_message": row.reason_message,
                "transaction": (
                    {
                        "id": str(transaction.id),
                        "reference": transaction.reference,
                        "status": transaction.status,
                        "display_status": transaction.status,
                    }
                    if transaction is not None
                    else None
                ),
            }
        )
    return out


def detail(session: Session, run: PayinRun, admin: Admin) -> dict[str, object]:
    from app.modules.admin.common import has_permission

    payment = _payment(session, run)
    execution = _execution(session, payment)
    overall = overall_status(run, payment, execution)
    account = salary_account(session, run.user_id)
    settings = get_settings()
    instructions = None
    if run.status == "awaiting_payment" and run.method == "demo_bank" and account is not None:
        instructions = {
            "bank_name": account.bank_name or "",
            "account_name": account.account_name or "",
            "account_number": account.account_number or "",
            "amount_minor": run.amount_submitted_minor,
            "narration": run.narration,
            "app_url": settings.paystack_demo_bank_url,
        }
    timeline = [{"at": iso(run.created_at), "label": "Pay-in started"}]
    if payment is not None:
        timeline.append({"at": iso(payment.received_at), "label": "Payment received"})
        if payment.confirmed_at is not None:
            timeline.append({"at": iso(payment.confirmed_at), "label": "Payment confirmed"})
        if payment.auto_split_skipped_reason:
            timeline.append({"at": iso(payment.confirmed_at), "label": "Automatic split skipped"})
    if execution is not None:
        timeline.append(
            {
                "at": iso(execution.executed_at),
                "label": "Split "
                + EXECUTION_LABELS.get(execution.status, execution.status).lower(),
            }
        )
    if run.status in TERMINAL_RUN_STATUSES and run.closed_at is not None:
        timeline.append({"at": iso(run.closed_at), "label": OVERALL_LABELS[run.status]})
    timeline.sort(key=lambda item: item["at"] or "")
    manage = has_permission(admin, "payins_manage")
    check_at = None
    if run.last_checked_at is not None:
        ready = aware(run.last_checked_at) + timedelta(
            seconds=settings.payin_check_interval_seconds
        )
        check_at = iso(ready) if ready > utc_now() else None
    return {
        **summary(session, run),
        "environment": environment(),
        "note": run.note,
        "status": run.status,
        "provider_reference": run.provider_reference,
        "instructions": instructions,
        "expires_at": iso(run.expires_at),
        "salary_payment": (
            {
                "id": str(payment.id),
                "reference": payment.provider_reference,
                "status": payment.status,
                "amount_minor": payment.amount_minor,
                "confirmed_at": iso(payment.confirmed_at),
                "pay_cycle": splits_service.pay_cycle(payment),
                "auto_split_skipped_reason": payment.auto_split_skipped_reason,
                "skipped_message": skipped_message(payment),
            }
            if payment is not None
            else None
        ),
        "split": (
            {
                "execution_id": str(execution.id),
                "reference": execution.reference,
                "trigger": execution.trigger,
                "status": execution.status,
                "status_label": EXECUTION_LABELS.get(execution.status, execution.status),
                "base_minor": execution.salary_amount_minor,
                "available_minor": execution.available_minor,
                "allocations": allocations_out(session, execution),
                "allocated_wallets_minor": execution.allocated_wallets_minor,
                "transferred_beneficiaries_minor": execution.transferred_beneficiaries_minor,
                "pending_minor": execution.pending_minor,
                "remaining_minor": execution.remaining_minor,
            }
            if execution is not None
            else None
        ),
        "timeline": timeline,
        "actions": {
            "can_cancel": manage and run.status == "awaiting_payment",
            "can_check_provider": manage and run.status == "awaiting_payment",
            "check_available_at": check_at,
            "can_split_now": (
                manage
                and overall == "confirmed_not_split"
                and payment is not None
                and payment.split_status == "unsplit"
            ),
        },
    }


def list_runs(
    session: Session,
    *,
    status: str | None,
    user_id: str | None,
    admin_id: str | None,
    start: datetime | None,
    end: datetime | None,
    q: str | None,
    cursor: str | None,
    limit: int,
) -> dict[str, object]:
    expire_stale(session)
    query = select(PayinRun)
    try:
        if user_id:
            query = query.where(PayinRun.user_id == UUID(user_id))
        if admin_id:
            query = query.where(PayinRun.admin_id == UUID(admin_id))
    except ValueError:
        raise AppError("INVALID_FILTER", "That filter isn't valid.", 422) from None
    if start is not None:
        query = query.where(PayinRun.created_at >= start)
    if end is not None:
        query = query.where(PayinRun.created_at < end)
    if q:
        term = f"%{q.strip()}%"
        query = query.join(User, User.id == PayinRun.user_id).where(
            or_(
                PayinRun.reference.ilike(term),
                User.email.ilike(term),
                User.first_name.ilike(term),
                User.last_name.ilike(term),
            )
        )
    rows = session.scalars(
        query.order_by(PayinRun.created_at.desc(), PayinRun.id.desc()).limit(2000)
    ).all()
    items = [summary(session, run) for run in rows]
    if status:
        items = [item for item in items if item["overall_status"] == status]
    offset = splits_service.parse_cursor(cursor)
    page = items[offset : offset + limit]
    more = len(items) > offset + limit
    return {"items": page, "next_cursor": str(offset + limit) if more else None}


def check(session: Session, admin: Admin, run: PayinRun, ip: str) -> None:
    """Looks again for the run's money: retries credits whose webhook couldn't be processed."""
    if run.status != "awaiting_payment":
        raise AppError("PAYIN_NOT_WAITING", "This pay-in isn't waiting for money.", 409)
    interval = get_settings().payin_check_interval_seconds
    if run.last_checked_at is not None:
        ready = aware(run.last_checked_at) + timedelta(seconds=interval)
        wait = int((ready - utc_now()).total_seconds())
        if wait > 0:
            raise AppError(
                "REQUERY_TOO_SOON",
                "Wait a moment before checking again.",
                429,
                headers={"Retry-After": str(wait)},
                details={"retry_after_seconds": wait},
            )
    run.last_checked_at = utc_now()
    record(session, "admin.payin_checked", admin.id, ip, target_type="payin_run", target_id=run.id)


async def recheck_failed_credits(session: Session, run: PayinRun) -> None:
    """Re-verifies Paystack credits for this run's account that failed to process before."""
    account = salary_account(session, run.user_id)
    if account is None or get_settings().payments_provider != "paystack":
        return
    from app.api.v1.webhooks import process_paystack_credit

    events = session.scalars(
        select(WebhookEvent).where(
            WebhookEvent.provider == "paystack",
            WebhookEvent.status == "failed",
        )
    ).all()
    for event in events:
        if str(event.payload_redacted.get("salary_account_id") or "") == str(account.id):
            await process_paystack_credit(session, event)


def cancel(session: Session, admin: Admin, run: PayinRun, ip: str) -> None:
    if run.status != "awaiting_payment":
        raise AppError(
            "PAYIN_NOT_CANCELLABLE", "Only a pay-in waiting for money can be cancelled.", 409
        )
    run.status = "cancelled"
    run.closed_at = utc_now()
    run.updated_at = utc_now()
    record(
        session, "admin.payin_cancelled", admin.id, ip, target_type="payin_run", target_id=run.id
    )


def split_now(
    session: Session, admin: Admin, run: PayinRun, idempotency_key: str | None, ip: str
) -> None:
    if not idempotency_key or len(idempotency_key) > 100:
        raise AppError("IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header.", 400)
    key = f"admin:{admin.id}:{idempotency_key}"
    if session.scalar(select(SplitExecution.id).where(SplitExecution.idempotency_key == key)):
        return
    payment = _payment(session, run)
    if (
        payment is None
        or payment.split_status != "unsplit"
        or run_overall(session, run) != "confirmed_not_split"
    ):
        raise AppError("SPLIT_NOT_AVAILABLE", "This payment can't be split now.", 409)
    user = session.get(User, run.user_id)
    assert user is not None
    if not splits_service.can_execute_for(session, user).allowed:
        raise AppError("SPLIT_NOT_AVAILABLE", "The user's account can't split salary now.", 409)
    try:
        with session.begin_nested():
            engine.execute(session, user, trigger="admin", idempotency_key=key)
    except AppError as error:
        raise AppError("SPLIT_NOT_AVAILABLE", error.message, 409) from None
    close_if_finished(session, run)
    record(session, "admin.payin_split", admin.id, ip, target_type="payin_run", target_id=run.id)
