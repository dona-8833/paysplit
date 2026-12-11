"""Security activity route (FR-26)."""

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.audit import activity
from app.modules.audit.schemas import SecurityActivityPage
from app.modules.users.models import User

router = APIRouter(prefix="/me", tags=["security"])


@router.get("/security-activity", response_model=SecurityActivityPage)
def security_activity(
    response: Response,
    cursor: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=20, ge=1, le=50),
    user: User = Depends(current_user),
    session: Session = Depends(get_db),
) -> SecurityActivityPage:
    response.headers["Cache-Control"] = "no-store"
    return activity.page(session, user.id, utc_now(), cursor, limit)
