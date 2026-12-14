"""POST /demo/pay-salary: the demo account pays itself a test salary (DEMO_ACCOUNT_ENABLED)."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.demo import service
from app.modules.users.models import User

router = APIRouter(prefix="/demo", tags=["demo"])


class PaySalaryRequest(BaseModel):
    amount_minor: int = Field(gt=0)


class PaySalaryResponse(BaseModel):
    payment_id: str
    amount_minor: int
    split_execution_id: str | None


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
    )
