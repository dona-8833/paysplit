"""GET /admin/overview (FR-30): counts across PaySplit, and the latest test pay-ins."""

from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.modules.admin import payins
from app.modules.admin.common import aware, utc_now
from app.modules.admin.deps import require_permission
from app.modules.admin.models import Admin, PayinRun
from app.modules.salary_account.models import SalaryPayment
from app.modules.users.models import User

router = APIRouter()


@router.get("/overview")
def overview(
    _: Admin = Depends(require_permission("overview_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    payins.expire_stale(session)
    users = session.scalars(select(User)).all()
    by_kyc: dict[str, int] = {}
    for user in users:
        by_kyc[user.kyc_status] = by_kyc.get(user.kyc_status, 0) + 1
    verified = by_kyc.get("approved", 0)

    def salary_totals(*where: ColumnElement[bool]) -> tuple[int, int]:
        total, count = session.execute(
            select(func.coalesce(func.sum(SalaryPayment.amount_minor), 0), func.count()).where(
                SalaryPayment.status == "confirmed", *where
            )
        ).one()
        return int(total), int(count)

    confirmed_total, confirmed_count = salary_totals()
    test_total, test_count = salary_totals(SalaryPayment.origin == "admin_test_payin")
    paid_users = int(
        session.scalar(
            select(func.count(func.distinct(SalaryPayment.user_id))).where(
                SalaryPayment.status == "confirmed"
            )
        )
        or 0
    )
    last_confirmed = session.scalar(
        select(func.max(SalaryPayment.confirmed_at)).where(SalaryPayment.status == "confirmed")
    )
    week_ago = utc_now() - timedelta(days=7)
    runs_7d = int(
        session.scalar(
            select(func.count()).select_from(PayinRun).where(PayinRun.created_at >= week_ago)
        )
        or 0
    )
    open_runs = int(
        session.scalar(
            select(func.count()).select_from(PayinRun).where(PayinRun.status == "awaiting_payment")
        )
        or 0
    )
    active = [user for user in users if user.status == "active"]
    eligible = sum(1 for user in active if payins.eligibility(session, user)["eligible"])
    recent = session.scalars(
        select(PayinRun).order_by(PayinRun.created_at.desc(), PayinRun.id.desc()).limit(5)
    ).all()
    session.commit()
    return {
        "as_of": utc_now().isoformat(),
        "environment": payins.environment(),
        "users": {
            "total": len(users),
            "verified": verified,
            "unverified": len(users) - verified,
            "closed": sum(1 for user in users if user.status == "closed"),
            "by_kyc_status": by_kyc,
            "email_unverified": sum(1 for user in users if user.email_verified_at is None),
        },
        "salary": {
            "confirmed_total_minor": confirmed_total,
            "confirmed_count": confirmed_count,
            "confirmed_users": paid_users,
            "admin_test_payins_total_minor": test_total,
            "admin_test_payins_count": test_count,
            "last_confirmed_at": aware(last_confirmed).isoformat() if last_confirmed else None,
        },
        "payins": {"eligible_users": eligible, "open_runs": open_runs, "runs_last_7_days": runs_7d},
        "recent_payin_runs": [payins.summary(session, run) for run in recent],
    }
