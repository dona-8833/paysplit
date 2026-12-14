"""The demo account's endpoints (DEMO_ACCOUNT_ENABLED).

- POST /demo/pay-salary: the demo account pays itself a test salary.
- GET /admin/demo-account and POST /admin/demo-account/reset: admin Settings, to see the demo
  account and start it over.
"""

from datetime import datetime

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import current_user, request_ip
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.admin.common import record
from app.modules.admin.deps import require_permission
from app.modules.admin.models import Admin
from app.modules.demo import service
from app.modules.users.models import User

router = APIRouter(prefix="/demo", tags=["demo"])


class PaySalaryRequest(BaseModel):
    amount_minor: int = Field(gt=0)


class PaySalaryResponse(BaseModel):
    payment_id: str
    amount_minor: int
    split_execution_id: str | None
    # Why it wasn't split on arrival (e.g. NO_ACTIVE_RULES); null when it was.
    split_skipped_reason: str | None = None


@router.post("/pay-salary", response_model=PaySalaryResponse, status_code=201)
def pay_salary(
    data: PaySalaryRequest,
    user: User = Depends(current_user),
    session: Session = Depends(get_db),
) -> PaySalaryResponse:
    """Only the demo account; anyone else gets 404, as if the endpoint didn't exist."""
    limiter.check(f"demo-pay-salary:{user.id}", 30, 3600)
    payment = service.pay_salary(session, user, data.amount_minor)
    session.commit()
    return PaySalaryResponse(
        payment_id=str(payment.id),
        amount_minor=payment.amount_minor,
        split_execution_id=str(payment.split_execution_id) if payment.split_execution_id else None,
        split_skipped_reason=None
        if payment.split_execution_id
        else payment.auto_split_skipped_reason,
    )


admin_router = APIRouter(prefix="/admin/demo-account", tags=["admin"])


class DemoAccountState(BaseModel):
    created_at: datetime
    email_verified: bool
    kyc_status: str
    salary_account_status: str | None


class DemoAccountOut(BaseModel):
    enabled: bool
    email: str
    account: DemoAccountState | None


@admin_router.get("", response_model=DemoAccountOut)
def demo_account(
    admin: Admin = Depends(require_permission("demo_manage")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    return service.status(session)


@admin_router.post("/reset", response_model=DemoAccountOut)
def reset_demo_account(
    request: Request,
    admin: Admin = Depends(require_permission("demo_manage")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    """Starts the demo account over from sign-up; its old records are kept, retired."""
    limiter.check(f"admin-demo-reset:{admin.id}", 20, 3600)
    had_account = service.reset(session)
    record(
        session,
        "admin.demo_account_reset",
        admin.id,
        request_ip(request),
        metadata={"had_account": had_account},
    )
    session.commit()
    return service.status(session)
