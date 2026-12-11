"""Account closure routes (FR-25)."""

from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import request_ip, require_email_verified
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.auth import step_up
from app.modules.auth.router import clear_refresh_cookie
from app.modules.users import closure
from app.modules.users.models import User
from app.modules.users.schemas import ClosureBody

router = APIRouter(prefix="/me/closure", tags=["users"])


@router.get("")
def get_closure(
    response: Response,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    """What closing would involve right now: blockers, balances and consequences."""
    response.headers["Cache-Control"] = "no-store"
    return closure.overview(session, user)


@router.post("")
def request_closure(
    data: ClosureBody,
    request: Request,
    user: User = Depends(require_email_verified),
    step_up_token: str | None = Depends(step_up.step_up_token_header),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=128),
    session: Session = Depends(get_db),
) -> JSONResponse:
    """
    Closes the account at once when nothing is left in it, otherwise asks support to pay out
    the balance and close it. A retry with the same Idempotency-Key gets the first answer.
    """
    if not idempotency_key:
        raise AppError("IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header.", 400)
    earlier = closure.replay(session, user, idempotency_key)
    if earlier is None:
        limiter.check(f"closure:user:{user.id}", 5, 3600)
        # Checked here, not as a dependency, so a retried request doesn't need a fresh token.
        step_up.consume(session, user, step_up_token)
        result = closure.request_closure(
            session, user, data.reason_code, data.reason_text, idempotency_key, request_ip(request)
        )
        session.commit()
    else:
        result = earlier
    response = JSONResponse(content=jsonable_encoder(result))
    if result["state"] == "closed":
        clear_refresh_cookie(response)
    return response


@router.delete("", status_code=204)
def cancel_closure(
    request: Request,
    user: User = Depends(step_up.require_step_up),
    session: Session = Depends(get_db),
) -> Response:
    """Withdraws a pending closure request; the account carries on as before."""
    closure.cancel(session, user, request_ip(request))
    session.commit()
    return Response(status_code=204)
