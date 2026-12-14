"""GET /system/status (FR-28): whether transfers to banks are slower than usual.

Payouts count as delayed when enough outgoing bank transfers, across everyone, have been pending
longer than the threshold, or when an operator forces the state through settings. The answer is
cached briefly so polling clients can't turn it into a load on the database.
"""

from datetime import datetime, timedelta
from threading import Lock
from time import monotonic
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.config import get_settings
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.transactions.models import Transaction
from app.modules.users.models import User

router = APIRouter(prefix="/system", tags=["system"])

CACHE_SECONDS = 60
DEFAULT_MESSAGE = (
    "Transfers to banks are taking longer than usual. Your money is safe and we won't pay twice."
)
OUTGOING = ("beneficiary_transfer",)


class PayoutsStatus(BaseModel):
    state: Literal["ok", "delayed"]
    message: str | None
    since: datetime | None


class SystemStatus(BaseModel):
    payouts: PayoutsStatus


_cache: tuple[float, SystemStatus] | None = None
_lock = Lock()


def clear_cache() -> None:
    global _cache
    with _lock:
        _cache = None


def compute(session: Session, now: datetime) -> SystemStatus:
    settings = get_settings()
    message = settings.payouts_status_message.strip() or DEFAULT_MESSAGE
    override = settings.payouts_status_override.strip().lower()
    if override == "ok":
        return SystemStatus(payouts=PayoutsStatus(state="ok", message=None, since=None))
    if override == "delayed":
        return SystemStatus(payouts=PayoutsStatus(state="delayed", message=message, since=None))
    if settings.payouts_mode != "provider":
        # Recorded transfers wait on purpose until payouts are switched on: not a delay.
        return SystemStatus(payouts=PayoutsStatus(state="ok", message=None, since=None))
    cutoff = now - timedelta(minutes=settings.payouts_delay_after_minutes)
    stuck, oldest = session.execute(
        select(func.count(Transaction.id), func.min(Transaction.created_at)).where(
            Transaction.type.in_(OUTGOING),
            Transaction.status == "pending",
            Transaction.created_at < cutoff,
        )
    ).one()
    if stuck >= max(1, settings.payouts_delay_min_stuck):
        return SystemStatus(payouts=PayoutsStatus(state="delayed", message=message, since=oldest))
    return SystemStatus(payouts=PayoutsStatus(state="ok", message=None, since=None))


@router.get("/status", response_model=SystemStatus)
def system_status(
    _: User = Depends(current_user), session: Session = Depends(get_db)
) -> SystemStatus:
    global _cache
    with _lock:
        if _cache is not None and monotonic() - _cache[0] < CACHE_SECONDS:
            return _cache[1]
    status = compute(session, utc_now())
    with _lock:
        _cache = (monotonic(), status)
    return status
