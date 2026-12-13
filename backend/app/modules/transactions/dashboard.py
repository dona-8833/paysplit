"""GET /dashboard/summary (FR-21): balances, period totals, splits, flows and attention items."""

from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_email_verified
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.db.session import get_db
from app.modules.salary_account import service as salary_service
from app.modules.salary_account.models import SalaryPayment
from app.modules.split_rules import service as rules
from app.modules.splits import engine
from app.modules.splits import service as splits_service
from app.modules.splits.models import SplitExecution
from app.modules.transactions.models import Transaction
from app.modules.transactions.schemas import (
    AttentionItem,
    AttentionLink,
    DashboardBalances,
    DashboardPeriod,
    DashboardRunNow,
    DashboardSalaryAccount,
    DashboardSummary,
    DashboardWallet,
    MonthlyFlow,
    PeriodTotals,
    SalaryInConfirmation,
)
from app.modules.transactions.service import bounds, item
from app.modules.users.models import User
from app.modules.wallets.models import Wallet
from app.modules.wallets.service import balance as wallet_balance
from app.modules.wallets.service import progress

router = APIRouter(prefix="/dashboard", tags=["dashboard"])
LAGOS = ZoneInfo("Africa/Lagos")
UTC = ZoneInfo("UTC")

PeriodKey = Literal["this_month", "last_month", "last_3_months", "year_to_date", "custom"]

# Statuses of a transfer that has left (or is leaving) but hasn't settled.
UNSETTLED = ("pending", "processing", "retrying")
FLOW_MONTHS = 6
FAILED_TRANSFER_DAYS = 7


# Periods


def period_label(start: date, end: date) -> str:
    """'1–31 Dec 2026', '1 Nov – 11 Dec 2026', '1 Dec 2025 – 11 Jan 2026' or '11 Dec 2026'."""
    end_text = f"{end.day} {end:%b %Y}"
    if start == end:
        return end_text
    if (start.year, start.month) == (end.year, end.month):
        return f"{start.day}–{end_text}"
    if start.year == end.year:
        return f"{start.day} {start:%b} – {end_text}"
    return f"{start.day} {start:%b %Y} – {end_text}"


def _month_start(day: date, months_back: int = 0) -> date:
    index = day.year * 12 + day.month - 1 - months_back
    return date(index // 12, index % 12 + 1, 1)


def period_bounds(
    key: str, from_date: date | None, to_date: date | None, today: date
) -> tuple[date, date]:
    if key == "custom":
        if from_date is None or to_date is None or from_date > to_date:
            raise ValueError("custom period needs a valid from/to")
        return from_date, to_date
    if key == "this_month":
        return _month_start(today), today
    if key == "last_month":
        start = _month_start(today, 1)
        return start, _month_start(today) - timedelta(days=1)
    if key == "last_3_months":
        return _month_start(today, 2), today
    if key == "year_to_date":
        return today.replace(month=1, day=1), today
    raise ValueError("invalid period")


def _invalid(field: str, message: str) -> AppError:
    return AppError(
        "VALIDATION_ERROR", "The dashboard period is invalid.", 422, fields={field: message}
    )


# Sections


def period_totals(session: Session, user: User, start: date, end: date) -> PeriodTotals:
    """Successful money movements in the period, summed in SQL by type."""
    lo, hi = bounds(start, end)
    rows = session.execute(
        select(
            Transaction.type,
            func.count(Transaction.id),
            func.coalesce(func.sum(Transaction.amount_minor), 0),
            func.coalesce(func.sum(Transaction.fee_minor), 0),
        )
        .where(
            Transaction.user_id == user.id,
            Transaction.status == "successful",
            Transaction.created_at >= lo,
            Transaction.created_at < hi,
        )
        .group_by(Transaction.type)
    ).all()
    totals = PeriodTotals()
    for kind, count, amount, fees in rows:
        amount, fees = int(amount), int(fees)
        totals.fees_charged_minor += fees + (amount if kind == "fee" else 0)
        if kind == "salary_credit":
            totals.salary_received_minor += amount
            totals.salary_received_count += int(count)
        elif kind == "wallet_allocation":
            totals.allocated_to_wallets_minor += amount
        elif kind == "beneficiary_transfer":
            totals.transferred_to_beneficiaries_minor += amount
        elif kind == "wallet_to_salary":
            totals.moved_back_from_wallets_minor += amount
        elif kind in {"transfer_reversal", "refund"}:
            totals.returned_to_salary_minor += amount
    totals.total_allocated_minor = (
        totals.allocated_to_wallets_minor + totals.transferred_to_beneficiaries_minor
    )
    totals.kept_in_wallets_minor = max(
        0, totals.allocated_to_wallets_minor - totals.moved_back_from_wallets_minor
    )
    totals.salary_remaining_minor = max(
        0,
        totals.salary_received_minor
        - totals.kept_in_wallets_minor
        - totals.transferred_to_beneficiaries_minor,
    )
    return totals


def pending_outgoing(session: Session, user: User) -> int:
    """Transfers to beneficiaries that haven't settled: on their way, never counted as sent."""
    total = session.scalar(
        select(func.coalesce(func.sum(Transaction.amount_minor + Transaction.fee_minor), 0)).where(
            Transaction.user_id == user.id,
            Transaction.type == "beneficiary_transfer",
            Transaction.status.in_(UNSETTLED),
        )
    )
    return int(total or 0)


def monthly_flow(session: Session, user: User, start: date, end: date) -> list[MonthlyFlow]:
    """One entry per month from the period's start (at least the last six months) to its end."""
    first = min(_month_start(start), _month_start(end, FLOW_MONTHS - 1))
    lo, hi = bounds(first, end)
    rows = session.execute(
        select(Transaction.type, Transaction.amount_minor, Transaction.created_at).where(
            Transaction.user_id == user.id,
            Transaction.status == "successful",
            Transaction.type.in_(["salary_credit", "wallet_allocation", "beneficiary_transfer"]),
            Transaction.created_at >= lo,
            Transaction.created_at < hi,
        )
    ).all()
    sums: defaultdict[str, defaultdict[str, int]] = defaultdict(lambda: defaultdict(int))
    for kind, amount, created_at in rows:
        moment = created_at if created_at.tzinfo else created_at.replace(tzinfo=UTC)
        sums[moment.astimezone(LAGOS).strftime("%Y-%m")][kind] += int(amount)
    months: list[MonthlyFlow] = []
    cursor = first
    while cursor <= end:
        key = cursor.strftime("%Y-%m")
        months.append(
            MonthlyFlow(
                month=key,
                salary_received_minor=sums[key]["salary_credit"],
                to_wallets_minor=sums[key]["wallet_allocation"],
                to_beneficiaries_minor=sums[key]["beneficiary_transfer"],
            )
        )
        cursor = _month_start(cursor, -1)
    return months


def attention(
    session: Session,
    user: User,
    account_status: str,
    schedule: dict[str, object],
    run_now: DashboardRunNow,
) -> list[AttentionItem]:
    """What the user should look at, most urgent first. Each item links to where it's resolved."""
    items: list[AttentionItem] = []
    active = account_status == "active"
    if not active:
        message = {
            "pending": "Your salary account is still being opened.",
            "failed": "Your salary account couldn't be opened. Open it to see what to do.",
            "suspended": "Your salary account is suspended. Contact support to restore it.",
        }.get(account_status, "Set up your salary account to start receiving your salary.")
        items.append(
            AttentionItem(
                code="SALARY_ACCOUNT_NOT_READY",
                message=message,
                link=AttentionLink(kind="salary_account"),
            )
        )
    if schedule.get("cycle_status") == "awaited":
        items.append(
            AttentionItem(
                code="SALARY_AWAITED",
                message="Your salary hasn't arrived yet. Check with your employer if it's late.",
                link=AttentionLink(kind="salary_account"),
            )
        )
    since = datetime.now(UTC) - timedelta(days=FAILED_TRANSFER_DAYS)
    failed_count, failed_amount = session.execute(
        select(
            func.count(Transaction.id), func.coalesce(func.sum(Transaction.amount_minor), 0)
        ).where(
            Transaction.user_id == user.id,
            Transaction.type == "beneficiary_transfer",
            Transaction.status == "failed",
            Transaction.created_at >= since,
        )
    ).one()
    if failed_count:
        noun = "transfer" if failed_count == 1 else "transfers"
        items.append(
            AttentionItem(
                code="FAILED_TRANSFERS_RECENT",
                message=f"{failed_count} {noun} to beneficiaries failed in the last 7 days.",
                count=int(failed_count),
                amount_minor=int(failed_amount),
                link=AttentionLink(kind="failed_transfers"),
            )
        )
    if run_now.unallocated_minor > 0:
        items.append(
            AttentionItem(
                code="UNALLOCATED_SALARY",
                message="Some of your salary hasn't been split yet.",
                amount_minor=run_now.unallocated_minor,
                link=AttentionLink(kind="run_now"),
            )
        )
    if user.expected_salary_day is None:
        items.append(
            AttentionItem(
                code="SALARY_DAY_NOT_SET",
                message="Set your salary day so we can tell you when to expect it.",
                link=AttentionLink(kind="salary_schedule"),
            )
        )
    if active and not rules.has_active_rule(session, user.id):
        items.append(
            AttentionItem(
                code="NO_ACTIVE_RULES",
                message="You have no active split rules, so salary stays in your account.",
                link=AttentionLink(kind="split_rules"),
            )
        )
    return items


def build_summary(
    session: Session, user: User, key: str, start: date, end: date
) -> DashboardSummary:
    settings = get_settings()
    account = salary_service.get_account(session, user)
    salary = salary_service.account_out(session, user, account)
    status = str(salary["status"])
    schedule: dict[str, object] = salary["schedule"]  # type: ignore[assignment]

    wallets = session.scalars(
        select(Wallet)
        .where(Wallet.user_id == user.id, Wallet.archived_at.is_(None))
        .order_by(Wallet.created_at, Wallet.id)
    ).all()
    wallet_rows = []
    for wallet in wallets:
        available = wallet_balance(session, wallet)
        wallet_rows.append(
            DashboardWallet(
                id=wallet.id,
                name=wallet.name,
                category=wallet.category,
                accent_color=wallet.accent_color,
                balance_minor=available,
                target_amount_minor=wallet.target_amount_minor,
                progress_percent=progress(available, wallet.target_amount_minor),
            )
        )

    unallocated = (
        sum(p.amount_minor for p in engine.unsplit_payments(session, user.id))
        if status == "active"
        else 0
    )
    allowance = splits_service.run_now_allowance(session, user)
    run_now = DashboardRunNow(
        allowed=allowance.allowed,
        reason_code=allowance.reason_code,
        message=allowance.message,
        unallocated_minor=unallocated,
    )

    in_confirmation = session.execute(
        select(
            func.count(SalaryPayment.id), func.coalesce(func.sum(SalaryPayment.amount_minor), 0)
        ).where(SalaryPayment.user_id == user.id, SalaryPayment.status == "received")
    ).one()

    recent_splits = session.scalars(
        select(SplitExecution)
        .where(SplitExecution.user_id == user.id)
        .order_by(SplitExecution.executed_at.desc(), SplitExecution.id.desc())
        .limit(settings.dashboard_recent_splits)
    ).all()
    recent_transactions = session.scalars(
        select(Transaction)
        .where(Transaction.user_id == user.id)
        .order_by(Transaction.created_at.desc(), Transaction.id.desc())
        .limit(settings.dashboard_recent_transactions)
    ).all()
    splits = [splits_service.summary_out(row) for row in recent_splits]

    return DashboardSummary(
        as_of=datetime.now(UTC),
        period=DashboardPeriod.model_validate(
            {
                "key": key,
                "from": start.isoformat(),
                "to": end.isoformat(),
                "label": period_label(start, end),
                "timezone": "Africa/Lagos",
            }
        ),
        salary_account=DashboardSalaryAccount.model_validate(
            {field: salary.get(field) for field in DashboardSalaryAccount.model_fields}
        ),
        balances=DashboardBalances(
            salary_account_minor=salary["balance_minor"],  # type: ignore[arg-type]
            unallocated_salary_minor=unallocated,
            wallets_total_minor=sum(row.balance_minor for row in wallet_rows),
            pending_outgoing_minor=pending_outgoing(session, user),
        ),
        period_totals=period_totals(session, user, start, end),
        salary_in_confirmation=SalaryInConfirmation(
            count=int(in_confirmation[0] or 0), amount_minor=int(in_confirmation[1] or 0)
        ),
        schedule=schedule,
        run_now=run_now,
        last_execution=splits[0] if splits else None,
        recent_splits=splits,
        wallets=wallet_rows,
        recent_transactions=[item(row) for row in recent_transactions],
        monthly_flow=monthly_flow(session, user, start, end),
        attention=attention(session, user, status, schedule, run_now),
    )


@router.get("/summary", response_model=DashboardSummary)
def summary(
    response: Response,
    period: PeriodKey = "this_month",
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> DashboardSummary:
    today = datetime.now(LAGOS).date()
    try:
        start, end = period_bounds(period, from_, to, today)
    except ValueError:
        raise _invalid("period", "Choose a start date on or before the end date.") from None
    if end > today:
        raise _invalid("to", "Must be today or earlier")
    if (end - start).days + 1 > get_settings().statement_max_days:
        raise _invalid("from", "A period can cover up to 12 months")
    response.headers["Cache-Control"] = "no-store"
    return build_summary(session, user, period, start, end)
