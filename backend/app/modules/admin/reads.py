"""Read-only admin views of users, their money and salary payments (FR-30, FR-31).

Nothing here changes customer data. Account numbers are always masked; beneficiary numbers are
never decrypted. Opening a user's record is audited.
"""

import re
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import request_ip
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.admin import payins
from app.modules.admin.common import aware, mask_phone, record
from app.modules.admin.deps import require_permission
from app.modules.admin.models import Admin, PayinRun
from app.modules.beneficiaries.models import Beneficiary
from app.modules.kyc import service as kyc_service
from app.modules.kyc.models import KycVerification, WebhookEvent
from app.modules.ledger.models import LedgerJournal
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryAccount, SalaryPayment
from app.modules.split_rules import service as rules
from app.modules.split_rules.models import SplitRule
from app.modules.split_rules.readiness import execute_denial, reasons_for
from app.modules.splits import engine
from app.modules.splits import service as splits_service
from app.modules.splits.models import SplitAllocation, SplitExecution
from app.modules.transactions import trace as trace_service
from app.modules.transactions.dashboard import pending_outgoing
from app.modules.transactions.models import Transaction
from app.modules.transactions.schemas import TransactionPage
from app.modules.transactions.service import list_transactions
from app.modules.users import avatar as avatar_service
from app.modules.users.models import AccountClosureRequest, User
from app.modules.wallets import service as wallet_service
from app.modules.wallets.models import Wallet

# A customer's Account ID as the profile shows it: "USER0842196A".
ACCOUNT_ID = re.compile(r"USER([0-9A-Fa-f]{8})", re.IGNORECASE)
router = APIRouter()

LAGOS = ZoneInfo("Africa/Lagos")
SCAN_LIMIT = 5000
KYC_LABELS = {
    "not_started": "Not started",
    "in_progress": "In progress",
    "pending_review": "Pending review",
    "approved": "Approved",
    "declined": "Declined",
    "expired": "Expired",
}
PAYMENT_STATUS_LABELS = {"received": "Received", "confirmed": "Confirmed", "reversed": "Reversed"}
SPLIT_STATE_LABELS = {
    "split": "Split",
    "not_split": "Not split",
    "waiting": "Waiting",
    "not_applicable": "Not applicable",
}
ORIGIN_LABELS = {"customer": "Customer", "admin_test_payin": "Admin test pay-in"}
CATEGORY_LABELS = {
    "savings": "Savings",
    "emergency": "Emergency",
    "rent": "Rent",
    "bills": "Bills",
    "education": "Education",
    "travel": "Travel",
    "investment": "Investment",
    "family": "Family",
    "personal": "Personal",
    "utilities": "Utilities",
    "other": "Other",
}


def iso(value: datetime | None) -> str | None:
    return aware(value).isoformat() if value is not None else None


def lagos_bounds(start: date | None, end: date | None) -> tuple[datetime | None, datetime | None]:
    """Lagos calendar days as UTC instants: [start 00:00, the day after end 00:00)."""
    if start is not None and end is not None:
        if end < start:
            raise AppError(
                "INVALID_RANGE", "The start date must be on or before the end date.", 422
            )
        if (end - start).days > 366:
            raise AppError("INVALID_RANGE", "Choose a range of 366 days or less.", 422)
    low = datetime.combine(start, time(), LAGOS) if start else None
    high = datetime.combine(end + timedelta(days=1), time(), LAGOS) if end else None
    return low, high


def page_of(items: list[Any], cursor: str | None, limit: int) -> dict[str, object]:
    offset = splits_service.parse_cursor(cursor)
    more = len(items) > offset + limit
    return {
        "items": items[offset : offset + limit],
        "next_cursor": str(offset + limit) if more else None,
    }


def full_name(user: User | None) -> str:
    return f"{user.first_name} {user.last_name}".strip() if user else "Unknown"


def get_user(session: Session, user_id: str) -> User:
    try:
        user = session.get(User, UUID(user_id))
    except ValueError:
        user = None
    if user is None:
        raise AppError("NOT_FOUND", "User not found.", 404)
    return user


# --- Users -------------------------------------------------------------------------------------


def account_status(session: Session, user: User) -> str:
    if user.status == "closed":
        return "closed"
    if user.status == "suspended":
        return "disabled"
    closing = session.scalar(
        select(AccountClosureRequest.id).where(
            AccountClosureRequest.user_id == user.id, AccountClosureRequest.status == "pending"
        )
    )
    return "closing" if closing else "active"


def user_row(session: Session, user: User) -> dict[str, object]:
    account = payins.salary_account(session, user.id)
    return {
        "id": str(user.id),
        "full_name": full_name(user),
        "email": user.email,
        "phone_masked": mask_phone(user.phone_e164),
        "verification": "verified" if user.kyc_status == "approved" else "unverified",
        "kyc_status": user.kyc_status,
        "kyc_status_label": KYC_LABELS.get(user.kyc_status, user.kyc_status.title()),
        "salary_account_status": account.status if account else "none",
        "account_status": account_status(session, user),
        "created_at": iso(user.created_at),
        "payin": payins.eligibility(session, user),
    }


def kyc_method_label(kyc: KycVerification | None) -> str | None:
    """ "BVN + Biometrics ID": the ID number checked, and the selfie when there was one."""
    if kyc is None:
        return None
    id_name = kyc_service.ID_NUMBER_TYPES.get(kyc.method, kyc.method.upper())
    if kyc.liveness_status in {"not_started", "not_required"}:
        return id_name
    return f"{id_name} + Biometrics ID"


def latest_kyc(session: Session, user: User) -> KycVerification | None:
    return session.scalar(
        select(KycVerification)
        .where(KycVerification.user_id == user.id)
        .order_by(KycVerification.created_at.desc())
        .limit(1)
    )


def paid_total(session: Session, user: User) -> int:
    return int(
        session.scalar(
            select(func.coalesce(func.sum(SalaryPayment.amount_minor), 0)).where(
                SalaryPayment.user_id == user.id, SalaryPayment.status == "confirmed"
            )
        )
        or 0
    )


def list_extras(session: Session, user: User) -> dict[str, object]:
    """The Manage Users columns that cost a query each: only worked out for the rows on a page."""
    account = payins.salary_account(session, user.id)
    schedule = salary_service.schedule(session, user)
    return {
        "country_code": user.country_code or "NG",
        "kyc_method_label": kyc_method_label(latest_kyc(session, user)),
        "salary_account": (
            {
                "bank_name": account.bank_name or "",
                "account_number_masked": payins.masked(account.account_number),
                "currency": "NGN",
            }
            if account is not None and account.status == "active"
            else None
        ),
        "total_paid_minor": paid_total(session, user),
        "salary_day": user.expected_salary_day,
        "monthly_salary_minor": user.monthly_salary_minor,
        "paid_this_cycle": schedule.get("cycle_status") == "received",
    }


@router.get("/users")
def list_users(
    _: Admin = Depends(require_permission("users_read")),
    session: Session = Depends(get_db),
    q: str | None = Query(default=None, max_length=100),
    verification: str | None = Query(default=None, max_length=20),
    kyc_status: str | None = Query(default=None, max_length=30),
    salary_account_status: str | None = Query(default=None, max_length=20),
    payin_eligible: str | None = Query(default=None, max_length=5),
    account_status_: str | None = Query(default=None, alias="account_status", max_length=20),
    sort: str = Query(default="-created_at", max_length=20),
    cursor: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=20, ge=1, le=100),
) -> dict[str, object]:
    query = select(User)
    account_id = ACCOUNT_ID.fullmatch(q.strip()) if q else None
    if account_id:
        # The customer's "Account ID" (USER + the first 8 hex digits of their id).
        query = query.where(cast(User.id, String).ilike(f"{account_id.group(1)}%"))
    elif q:
        term = f"%{q.strip()}%"
        query = query.where(
            or_(
                User.email.ilike(term),
                User.first_name.ilike(term),
                User.last_name.ilike(term),
                (User.first_name + " " + User.last_name).ilike(term),
            )
        )
    if verification == "verified":
        query = query.where(User.kyc_status == "approved")
    elif verification == "unverified":
        query = query.where(User.kyc_status != "approved")
    if kyc_status:
        query = query.where(User.kyc_status == kyc_status)
    order = {
        "created_at": (User.created_at.asc(), User.id.asc()),
        "name": (User.first_name.asc(), User.last_name.asc(), User.id.asc()),
    }.get(sort, (User.created_at.desc(), User.id.desc()))
    users = session.scalars(query.order_by(*order).limit(SCAN_LIMIT)).all()
    payins.expire_stale(session)
    rows = [user_row(session, user) for user in users]
    if salary_account_status:
        rows = [r for r in rows if r["salary_account_status"] == salary_account_status]
    if account_status_:
        rows = [r for r in rows if r["account_status"] == account_status_]
    if payin_eligible in {"true", "false"}:
        wanted = payin_eligible == "true"
        rows = [r for r in rows if r["payin"]["eligible"] is wanted]  # type: ignore[index]
    page = page_of(rows, cursor, limit)
    by_id = {str(user.id): user for user in users}
    for row in page["items"]:  # type: ignore[attr-defined]
        row.update(list_extras(session, by_id[row["id"]]))
    session.commit()
    return {**page, "total_estimate": len(rows)}


@router.get("/users/{user_id}")
def user_detail(
    user_id: str,
    request: Request,
    admin: Admin = Depends(require_permission("users_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    user = get_user(session, user_id)
    account = payins.salary_account(session, user.id)
    kyc = session.scalar(
        select(KycVerification)
        .where(KycVerification.user_id == user.id)
        .order_by(KycVerification.created_at.desc())
        .limit(1)
    )
    closure = session.scalar(
        select(AccountClosureRequest)
        .where(AccountClosureRequest.user_id == user.id)
        .order_by(AccountClosureRequest.requested_at.desc())
        .limit(1)
    )
    wallets = session.scalars(
        select(Wallet).where(Wallet.user_id == user.id, Wallet.archived_at.is_(None))
    ).all()
    photo = avatar_service.get(session, user.id)
    unsplit = engine.unsplit_payments(session, user.id)
    schedule = salary_service.schedule(session, user)
    day = schedule.get("expected_salary_day")
    last_run = session.scalar(
        select(PayinRun)
        .where(PayinRun.user_id == user.id)
        .order_by(PayinRun.created_at.desc())
        .limit(1)
    )
    last_run_out = None
    if last_run is not None:
        overall = payins.run_overall(session, last_run)
        last_run_out = {
            "id": str(last_run.id),
            "reference": last_run.reference,
            "overall_status": overall,
            "overall_status_label": payins.OVERALL_LABELS[overall],
            "created_at": iso(last_run.created_at),
        }

    def count(model: Any, *where: Any) -> int:
        return int(session.scalar(select(func.count()).select_from(model).where(*where)) or 0)

    body = {
        "profile": {
            "id": str(user.id),
            "first_name": user.first_name,
            "last_name": user.last_name,
            "email": user.email,
            "email_verified": user.email_verified_at is not None,
            "phone_masked": mask_phone(user.phone_e164),
            "country_code": user.country_code or "NG",
            "created_at": iso(user.created_at),
            "account_status": account_status(session, user),
            "avatar_url": avatar_service.data_url(photo) if photo else None,
            "closure": (
                {"status": closure.status, "requested_at": iso(closure.requested_at)}
                if closure is not None
                else None
            ),
        },
        "verification": {
            "status": "verified" if user.kyc_status == "approved" else "unverified",
            "kyc_status": user.kyc_status,
            "kyc_status_label": KYC_LABELS.get(user.kyc_status, user.kyc_status.title()),
            "id_type": kyc.method if kyc else None,
            "id_masked": f"*******{kyc.id_last4}" if kyc and kyc.id_last4 else None,
            "decided_at": iso(kyc.approved_at) if kyc else None,
            "liveness_status": kyc.liveness_status if kyc else None,
            "identity_status": kyc.identity_status if kyc else None,
            "method_label": kyc_method_label(kyc),
            "submitted_at": iso(kyc.created_at) if kyc else None,
        },
        "salary_account": (
            {
                "status": account.status,
                "account_name": account.account_name or "",
                "account_number_masked": payins.masked(account.account_number),
                "bank_name": account.bank_name or "",
                "is_test": account.is_test,
                "provisioned_at": iso(account.provisioned_at),
                "failure_code": account.failure_code,
            }
            if account is not None
            else None
        ),
        "balances": {
            "salary_account_minor": salary_service.balance_minor(session, account),
            "unallocated_salary_minor": sum(p.amount_minor for p in unsplit),
            "wallets_total_minor": sum(wallet_service.balance(session, w) for w in wallets),
            "pending_outgoing_minor": pending_outgoing(session, user),
        },
        "counts": {
            "wallets": len(wallets),
            "beneficiaries": count(
                Beneficiary, Beneficiary.user_id == user.id, Beneficiary.archived_at.is_(None)
            ),
            "beneficiary_categories": int(
                session.scalar(
                    select(func.count(func.distinct(Beneficiary.category))).where(
                        Beneficiary.user_id == user.id, Beneficiary.archived_at.is_(None)
                    )
                )
                or 0
            ),
            "active_rules": count(
                SplitRule,
                SplitRule.user_id == user.id,
                SplitRule.status == "active",
                SplitRule.deleted_at.is_(None),
            ),
            "salary_payments": count(SalaryPayment, SalaryPayment.user_id == user.id),
            "executions": count(SplitExecution, SplitExecution.user_id == user.id),
        },
        "schedule": {
            "expected_day": day,
            "next_expected_date": schedule.get("next_expected_salary_date"),
            "label": f"Day {day} of the month" if day else None,
            "monthly_salary_minor": user.monthly_salary_minor,
            "cycle_status": schedule.get("cycle_status"),
        },
        "total_paid_minor": paid_total(session, user),
        "payin": payins.eligibility(session, user),
        "last_payin_run": last_run_out,
    }
    record(
        session,
        "admin.user_viewed",
        admin.id,
        request_ip(request),
        target_type="user",
        target_id=user.id,
    )
    session.commit()
    return body


@router.post("/users/{user_id}/kyc/recheck")
async def recheck_kyc(
    user_id: str,
    request: Request,
    admin: Admin = Depends(require_permission("users_kyc_recheck")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    """Asks the provider for the latest decision; an approved user gets their salary account."""
    user = get_user(session, user_id)
    limiter.check(f"admin-kyc-recheck:{user.id}", 20, 3600)
    before = user.kyc_status
    await kyc_service.recheck(session, user)
    session.refresh(user)
    account = payins.salary_account(session, user.id)
    record(
        session,
        "admin.user_kyc_rechecked",
        admin.id,
        request_ip(request),
        target_type="user",
        target_id=user.id,
        metadata={"from": before, "to": user.kyc_status},
    )
    session.commit()
    return {
        "kyc_status": user.kyc_status,
        "kyc_status_label": KYC_LABELS.get(user.kyc_status, user.kyc_status.title()),
        "changed": before != user.kyc_status,
        "salary_account_status": account.status if account else None,
    }


@router.get("/users/{user_id}/wallets")
def user_wallets(
    user_id: str,
    include_archived: bool = False,
    _: Admin = Depends(require_permission("destinations_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    user = get_user(session, user_id)
    query = select(Wallet).where(Wallet.user_id == user.id)
    if not include_archived:
        query = query.where(Wallet.archived_at.is_(None))
    items = []
    for wallet in session.scalars(query.order_by(Wallet.created_at)).all():
        out = wallet_service.summary(session, wallet)
        items.append(
            {
                "id": str(wallet.id),
                "name": wallet.name,
                "category": wallet.category,
                "category_label": CATEGORY_LABELS.get(wallet.category, wallet.category.title()),
                "accent_color": wallet.accent_color,
                "target_amount_minor": wallet.target_amount_minor,
                "balance_minor": out.available_balance_minor,
                "pending_minor": 0,
                "progress_percent": out.progress_percent,
                "archived_at": iso(wallet.archived_at),
                "created_at": iso(wallet.created_at),
                "linked_rule": _linked(rules.linked_rule_for(session, "wallet", wallet.id)),
            }
        )
    return {"items": items}


def _linked(rule: dict[str, object] | None) -> dict[str, object] | None:
    return {**rule, "id": str(rule["id"])} if rule else None


@router.get("/users/{user_id}/beneficiaries")
def user_beneficiaries(
    user_id: str,
    include_archived: bool = False,
    _: Admin = Depends(require_permission("destinations_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    user = get_user(session, user_id)
    query = select(Beneficiary).where(Beneficiary.user_id == user.id)
    if not include_archived:
        query = query.where(Beneficiary.archived_at.is_(None))
    items = [
        {
            "id": str(row.id),
            "name": row.name,
            "category": row.category,
            "category_label": CATEGORY_LABELS.get(row.category, row.category.title()),
            "bank_name": row.bank_name,
            "account_name": row.account_name or "",
            "account_number_masked": f"******{row.account_last4}",
            "verified": row.name_verified_at is not None,
            "archived_at": iso(row.archived_at),
            "created_at": iso(row.created_at),
            "linked_rule": _linked(rules.linked_rule_for(session, "beneficiary", row.id)),
        }
        for row in session.scalars(query.order_by(Beneficiary.created_at)).all()
    ]
    return {"items": items}


def rule_out(session: Session, user: User, rule: SplitRule, denial: Any) -> dict[str, object]:
    found = rules.resolve_destination(session, user.id, rule.destination_type, rule.destination_id)
    reasons = reasons_for(rule, found, denial) if rule.deleted_at is None else []
    last = session.execute(
        select(SplitExecution, SplitAllocation)
        .join(SplitAllocation, SplitAllocation.execution_id == SplitExecution.id)
        .where(SplitAllocation.rule_id == rule.id)
        .order_by(SplitExecution.executed_at.desc())
        .limit(1)
    ).first()
    status = "deleted" if rule.deleted_at is not None else rule.status
    month_start = datetime.combine(datetime.now(LAGOS).date().replace(day=1), time(), LAGOS)
    allocated = session.scalar(
        select(func.coalesce(func.sum(SplitAllocation.actual_minor), 0))
        .join(SplitExecution, SplitAllocation.execution_id == SplitExecution.id)
        .where(
            SplitAllocation.rule_id == rule.id,
            SplitAllocation.status == "successful",
            SplitExecution.executed_at >= month_start,
        )
    )
    return {
        "id": str(rule.id),
        "name": rule.name,
        "destination": {
            "type": rule.destination_type,
            "id": str(rule.destination_id),
            "name": found.name if found else "Removed destination",
            "category": found.category if found else "other",
            "masked_account": found.masked_account if found else None,
            "archived": found is None or found.archived,
        },
        "method": rule.method,
        "fixed_amount_minor": rule.fixed_amount_minor,
        "percentage_bp": rule.percentage_bp,
        "priority": rule.priority,
        "status": status,
        "deleted_at": iso(rule.deleted_at),
        "version": rule.version,
        "readiness": {
            "can_execute": not reasons and status == "active",
            "reasons": [{"code": r.code, "message": r.message} for r in reasons],
        },
        "last_execution": (
            {
                "execution_id": str(last[0].id),
                "executed_at": iso(last[0].executed_at),
                "status": last[1].status,
                "reason_code": last[1].reason_code,
            }
            if last
            else None
        ),
        "allocated_this_month_minor": int(allocated or 0),
        "created_at": iso(rule.created_at),
        "updated_at": iso(rule.updated_at),
    }


@router.get("/users/{user_id}/split-rules")
def user_rules(
    user_id: str,
    status: str = Query(default="all", max_length=20),
    _: Admin = Depends(require_permission("rules_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    user = get_user(session, user_id)
    query = select(SplitRule).where(SplitRule.user_id == user.id)
    if status == "deleted":
        query = query.where(SplitRule.deleted_at.is_not(None))
    elif status != "all":
        query = query.where(SplitRule.status == status, SplitRule.deleted_at.is_(None))
    denial = execute_denial(session, user)
    rows = session.scalars(query.order_by(SplitRule.priority, SplitRule.created_at)).all()
    return {"items": [rule_out(session, user, rule, denial) for rule in rows]}


def execution_summary(execution: SplitExecution) -> dict[str, object]:
    return splits_service.summary_out(execution).model_dump(mode="json")


@router.get("/users/{user_id}/split-rules/{rule_id}/executions")
def rule_executions(
    user_id: str,
    rule_id: UUID,
    _: Admin = Depends(require_permission("executions_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    user = get_user(session, user_id)
    rows = session.scalars(
        select(SplitExecution)
        .join(SplitAllocation, SplitAllocation.execution_id == SplitExecution.id)
        .where(SplitExecution.user_id == user.id, SplitAllocation.rule_id == rule_id)
        .order_by(SplitExecution.executed_at.desc())
        .limit(50)
    ).all()
    return {"items": [execution_summary(row) for row in rows]}


@router.get("/users/{user_id}/executions")
def user_executions(
    user_id: str,
    _: Admin = Depends(require_permission("executions_read")),
    session: Session = Depends(get_db),
    cursor: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=20, ge=1, le=100),
) -> dict[str, object]:
    user = get_user(session, user_id)
    page = splits_service.list_executions(session, user, None, cursor, limit)
    return page.model_dump(mode="json")


@router.get("/users/{user_id}/executions/{execution_id}")
def user_execution(
    user_id: str,
    execution_id: UUID,
    _: Admin = Depends(require_permission("executions_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    user = get_user(session, user_id)
    execution = splits_service.get_owned(session, user, execution_id)
    body = splits_service.detail_out(session, user, execution).model_dump(mode="json")
    # Allocation links point at the real transactions, so the admin trace can open them.
    real = {
        str(t.split_allocation_id): t
        for t in session.scalars(
            select(Transaction).where(Transaction.split_execution_id == execution.id)
        ).all()
    }
    for allocation in body["allocations"]:
        found = real.get(str(allocation["id"]))
        if found is not None and allocation.get("transaction"):
            allocation["transaction"]["id"] = str(found.id)
            allocation["transaction"]["reference"] = found.reference
    run = session.scalar(
        select(PayinRun)
        .join(SalaryPayment, SalaryPayment.payin_run_id == PayinRun.id)
        .where(SalaryPayment.split_execution_id == execution.id)
        .limit(1)
    )
    body["payin_run"] = None
    if run is not None:
        starter = session.get(Admin, run.admin_id)
        body["payin_run"] = {
            "id": str(run.id),
            "reference": run.reference,
            "admin_name": f"{starter.first_name} {starter.last_name}" if starter else None,
        }
    return body


@router.get("/users/{user_id}/transactions", response_model=TransactionPage)
def user_transactions(
    user_id: str,
    type: list[str] | None = Query(default=None),
    wallet_id: UUID | None = None,
    beneficiary_id: UUID | None = None,
    q: str | None = Query(default=None, min_length=2, max_length=64),
    page: int = Query(default=1, ge=1, le=100_000),
    limit: int = Query(default=10, ge=1, le=50),
    _: Admin = Depends(require_permission("executions_read")),
    session: Session = Depends(get_db),
) -> TransactionPage:
    """A customer's transactions as they see them (Manage Users "Financial Activity")."""
    user = get_user(session, user_id)
    rows, next_cursor, total = list_transactions(
        session,
        user.id,
        types=type or [],
        statuses=[],
        wallet_id=wallet_id,
        beneficiary_id=beneficiary_id,
        start=None,
        end=None,
        query=q.strip() if q else None,
        cursor=None,
        limit=limit,
        page=page,
    )
    return TransactionPage(items=rows, next_cursor=next_cursor, total=total)


@router.get("/users/{user_id}/transactions/{transaction_id}/trace")
def user_trace(
    user_id: str,
    transaction_id: UUID,
    _: Admin = Depends(require_permission("executions_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    user = get_user(session, user_id)
    row = session.scalar(
        select(Transaction).where(Transaction.id == transaction_id, Transaction.user_id == user.id)
    )
    if row is None:
        raise AppError("NOT_FOUND", "Transaction not found.", 404)
    return trace_service.build(session, row).model_dump(mode="json")


# --- Salary payments ---------------------------------------------------------------------------


def split_state(payment: SalaryPayment) -> str:
    if payment.status != "confirmed":
        return "not_applicable"
    if payment.split_status == "split":
        return "split"
    return "not_split" if payment.auto_split_skipped_reason else "waiting"


def payment_row(session: Session, payment: SalaryPayment) -> dict[str, object]:
    user = session.get(User, payment.user_id)
    transaction = (
        session.get(Transaction, payment.transaction_id) if payment.transaction_id else None
    )
    state = split_state(payment)
    return {
        "id": str(payment.id),
        "reference": transaction.reference if transaction else None,
        "user": {
            "id": str(payment.user_id),
            "full_name": full_name(user),
            "email": user.email if user else None,
        },
        "amount_minor": payment.amount_minor,
        "currency": payment.currency,
        "status": payment.status,
        "status_label": PAYMENT_STATUS_LABELS.get(payment.status, payment.status.title()),
        "split_state": state,
        "split_state_label": SPLIT_STATE_LABELS[state],
        "auto_split_skipped_reason": payment.auto_split_skipped_reason,
        "origin": payment.origin,
        "origin_label": ORIGIN_LABELS.get(payment.origin, payment.origin),
        "is_test": payment.is_test,
        "pay_cycle": splits_service.pay_cycle(payment),
        "received_at": iso(payment.received_at),
        "confirmed_at": iso(payment.confirmed_at),
        "provider": payment.provider,
        "provider_reference": payment.provider_reference,
    }


def payments_page(
    session: Session,
    *,
    user_id: str | None,
    q: str | None,
    start: date | None,
    end: date | None,
    status: str | None,
    state: str | None,
    origin: str | None,
    cursor: str | None,
    limit: int,
) -> dict[str, object]:
    query = select(SalaryPayment)
    if user_id:
        query = query.where(SalaryPayment.user_id == get_user(session, user_id).id)
    if q:
        term = f"%{q.strip()}%"
        query = query.join(User, User.id == SalaryPayment.user_id).where(
            or_(
                SalaryPayment.provider_reference.ilike(term),
                User.email.ilike(term),
                User.first_name.ilike(term),
                User.last_name.ilike(term),
            )
        )
    low, high = lagos_bounds(start, end)
    if low is not None:
        query = query.where(SalaryPayment.received_at >= low)
    if high is not None:
        query = query.where(SalaryPayment.received_at < high)
    if status:
        query = query.where(SalaryPayment.status == status)
    if origin:
        query = query.where(SalaryPayment.origin == origin)
    payments = session.scalars(
        query.order_by(SalaryPayment.received_at.desc(), SalaryPayment.id.desc()).limit(SCAN_LIMIT)
    ).all()
    if state:
        payments = [p for p in payments if split_state(p) == state]
    offset = splits_service.parse_cursor(cursor)
    chosen = payments[offset : offset + limit]
    return {
        "items": [payment_row(session, p) for p in chosen],
        "next_cursor": str(offset + limit) if len(payments) > offset + limit else None,
        "total_estimate": len(payments),
    }


@router.get("/users/{user_id}/salary-payments")
def user_salary_payments(
    user_id: str,
    _: Admin = Depends(require_permission("salary_payments_read")),
    session: Session = Depends(get_db),
    cursor: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=20, ge=1, le=100),
) -> dict[str, object]:
    return payments_page(
        session,
        user_id=user_id,
        q=None,
        start=None,
        end=None,
        status=None,
        state=None,
        origin=None,
        cursor=cursor,
        limit=limit,
    )


@router.get("/salary-payments")
def salary_payments(
    _: Admin = Depends(require_permission("salary_payments_read")),
    session: Session = Depends(get_db),
    user_id: str | None = Query(default=None, max_length=40),
    q: str | None = Query(default=None, max_length=100),
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
    status: str | None = Query(default=None, max_length=20),
    split_state_: str | None = Query(default=None, alias="split_state", max_length=20),
    origin: str | None = Query(default=None, max_length=20),
    cursor: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=20, ge=1, le=100),
) -> dict[str, object]:
    return payments_page(
        session,
        user_id=user_id,
        q=q,
        start=from_,
        end=to,
        status=status,
        state=split_state_,
        origin=origin,
        cursor=cursor,
        limit=limit,
    )


@router.get("/salary-payments/{payment_id}")
def salary_payment(
    payment_id: UUID,
    _: Admin = Depends(require_permission("salary_payments_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    payment = session.get(SalaryPayment, payment_id)
    if payment is None:
        raise AppError("NOT_FOUND", "Salary payment not found.", 404)
    account = session.get(SalaryAccount, payment.salary_account_id)
    transaction = (
        session.get(Transaction, payment.transaction_id) if payment.transaction_id else None
    )
    journal = (
        session.get(LedgerJournal, payment.ledger_journal_id) if payment.ledger_journal_id else None
    )
    webhook = session.scalar(
        select(WebhookEvent).where(
            WebhookEvent.provider == "paystack",
            WebhookEvent.external_id == f"charge.success:{payment.provider_reference}",
        )
    )
    execution = (
        session.get(SplitExecution, payment.split_execution_id)
        if payment.split_execution_id
        else None
    )
    run = session.get(PayinRun, payment.payin_run_id) if payment.payin_run_id else None
    starter = session.get(Admin, run.admin_id) if run is not None else None
    timeline = [{"at": iso(payment.received_at), "label": "Payment received"}]
    if payment.confirmed_at is not None:
        timeline.append({"at": iso(payment.confirmed_at), "label": "Payment confirmed"})
    if execution is not None:
        timeline.append({"at": iso(execution.executed_at), "label": "Split"})
    elif payment.auto_split_skipped_reason:
        timeline.append({"at": iso(payment.confirmed_at), "label": "Automatic split skipped"})
    timeline.sort(key=lambda item: item["at"] or "")
    return {
        **payment_row(session, payment),
        "sender_name": payment.sender_name,
        "sender_account_masked": payment.sender_account_masked,
        "narration": payment.narration,
        "salary_account": {
            "id": str(payment.salary_account_id),
            "account_number_masked": payins.masked(account.account_number if account else None),
            "bank_name": (account.bank_name if account else None) or "",
            "is_test": bool(account and account.is_test),
        },
        "transaction": (
            {
                "id": str(transaction.id),
                "reference": transaction.reference,
                "status": transaction.status,
            }
            if transaction
            else None
        ),
        "journal": (
            {
                "id": str(journal.id),
                "reference": journal.idempotency_key,
                "posted_at": iso(journal.posted_at),
            }
            if journal
            else None
        ),
        "webhook": (
            {
                "received_at": iso(payment.received_at),
                "event_type": webhook.event_type,
                "verified_at": iso(webhook.processed_at),
            }
            if webhook
            else None
        ),
        "verification": None,
        "split": (
            {
                "execution": execution_summary(execution),
                "allocations": payins.allocations_out(session, execution),
            }
            if execution
            else None
        ),
        "skipped_message": payins.skipped_message(payment),
        "payin_run": (
            {
                "id": str(run.id),
                "reference": run.reference,
                "admin_name": f"{starter.first_name} {starter.last_name}" if starter else "",
            }
            if run
            else None
        ),
        "timeline": timeline,
    }
