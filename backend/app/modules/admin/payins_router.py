"""/admin/payins routes (FR-32). Reads need payins_read; starting needs payins_create; check,
cancel and split need payins_manage."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request
from sqlalchemy.orm import Session

from app.api.deps import request_ip
from app.db.session import get_db
from app.modules.admin import payins
from app.modules.admin.deps import require_permission
from app.modules.admin.models import Admin
from app.modules.admin.reads import lagos_bounds
from app.modules.admin.schemas import PayinCreate

router = APIRouter(prefix="/payins")

IdempotencyKey = Annotated[str | None, Header(alias="Idempotency-Key", max_length=100)]


@router.get("/review")
def review(
    user_id: str,
    _: Admin = Depends(require_permission("payins_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    body = payins.review(session, user_id)
    session.commit()
    return body


@router.get("/preview")
def preview(
    user_id: str,
    amount_minor: int,
    _: Admin = Depends(require_permission("payins_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    body = payins.preview(session, user_id, amount_minor)
    session.rollback()
    return body


@router.post("", status_code=201)
def start(
    data: PayinCreate,
    request: Request,
    idempotency_key: IdempotencyKey = None,
    admin: Admin = Depends(require_permission("payins_create")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    run = payins.start(
        session,
        admin,
        data.user_id,
        data.amount_minor,
        data.note,
        idempotency_key,
        request_ip(request),
    )
    session.commit()
    return payins.detail(session, run, admin)


@router.get("")
def list_runs(
    _: Admin = Depends(require_permission("payins_read")),
    session: Session = Depends(get_db),
    status: str | None = Query(default=None, max_length=40),
    user_id: str | None = Query(default=None, max_length=40),
    admin_id: str | None = Query(default=None, max_length=40),
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
    q: str | None = Query(default=None, max_length=100),
    cursor: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=20, ge=1, le=100),
) -> dict[str, object]:
    start, end = lagos_bounds(from_, to)
    body = payins.list_runs(
        session,
        status=status,
        user_id=user_id,
        admin_id=admin_id,
        start=start,
        end=end,
        q=q,
        cursor=cursor,
        limit=limit,
    )
    session.commit()
    return body


@router.get("/{run_id}")
def get_run(
    run_id: str,
    admin: Admin = Depends(require_permission("payins_read")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    run = payins.get_run(session, run_id)
    session.commit()
    return payins.detail(session, run, admin)


@router.post("/{run_id}/check")
async def check(
    run_id: str,
    request: Request,
    admin: Admin = Depends(require_permission("payins_manage")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    run = payins.get_run(session, run_id)
    payins.check(session, admin, run, request_ip(request))
    session.commit()
    await payins.recheck_failed_credits(session, run)
    session.commit()
    session.refresh(run)
    return payins.detail(session, run, admin)


@router.post("/{run_id}/cancel")
def cancel(
    run_id: str,
    request: Request,
    admin: Admin = Depends(require_permission("payins_manage")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    run = payins.get_run(session, run_id)
    payins.cancel(session, admin, run, request_ip(request))
    session.commit()
    return payins.detail(session, run, admin)


@router.post("/{run_id}/split")
def split(
    run_id: str,
    request: Request,
    idempotency_key: IdempotencyKey = None,
    admin: Admin = Depends(require_permission("payins_manage")),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    run = payins.get_run(session, run_id)
    payins.split_now(session, admin, run, idempotency_key, request_ip(request))
    session.commit()
    return payins.detail(session, run, admin)
