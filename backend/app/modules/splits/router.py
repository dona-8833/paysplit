"""Split overview, Run Now and split history routes (FR-18 to FR-20)."""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_capability
from app.core.exceptions import AppError
from app.db.session import get_db
from app.modules.audit.service import record
from app.modules.splits import engine, service
from app.modules.splits.models import SplitExecution
from app.modules.splits.schemas import (
    ExecutionDetailOut,
    ExecutionPage,
    OverviewOut,
    PreviewOut,
    RunNowRequest,
)
from app.modules.users.eligibility import Action
from app.modules.users.models import User

router = APIRouter(prefix="/splits", tags=["splits"])
RESTRICTED_ROUTES = {"run_now": Action.run_split_now}

viewer = require_capability(Action.view_dashboard)
runner = require_capability(Action.run_split_now)


@router.get("/overview", response_model=OverviewOut)
def overview(user: User = Depends(viewer), session: Session = Depends(get_db)) -> OverviewOut:
    return service.overview(session, user)


@router.get("/run-now/preview", response_model=PreviewOut)
def run_now_preview(user: User = Depends(runner), session: Session = Depends(get_db)) -> PreviewOut:
    return service.preview(session, user)


def _replay(session: Session, key: str) -> SplitExecution | None:
    return session.scalar(select(SplitExecution).where(SplitExecution.idempotency_key == key))


@router.post("/run-now", response_model=ExecutionDetailOut)
def run_now(
    data: RunNowRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=128),
    user: User = Depends(runner),
    session: Session = Depends(get_db),
) -> ExecutionDetailOut:
    if not idempotency_key:
        raise AppError("IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header.", 400)
    key = f"{user.id}:{idempotency_key}"
    # A retry of a split that already ran returns that split, never a second one.
    replay = _replay(session, key)
    if replay is not None:
        return service.detail_out(session, user, replay)
    token = engine.read_token(user, data.preview_token)
    try:
        execution = engine.execute(
            session, user, trigger="manual", idempotency_key=key, preview=token
        )
        record(
            session,
            "split.run_now",
            user.id,
            metadata={"execution_id": str(execution.id), "status": execution.status},
        )
        session.commit()
    except IntegrityError:
        # The same key raced in twice: the other request won; answer with its result.
        session.rollback()
        replay = _replay(session, key)
        if replay is None:
            raise
        return service.detail_out(session, user, replay)
    return service.detail_out(session, user, execution)


@router.get("/executions", response_model=ExecutionPage)
def list_executions(
    status: Literal["processing", "pending", "successful", "partially_completed", "failed"]
    | None = None,
    cursor: str | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(viewer),
    session: Session = Depends(get_db),
) -> ExecutionPage:
    return service.list_executions(session, user, status, cursor, limit)


@router.get("/executions/{execution_id}", response_model=ExecutionDetailOut)
def get_execution(
    execution_id: UUID, user: User = Depends(viewer), session: Session = Depends(get_db)
) -> ExecutionDetailOut:
    return service.detail_out(session, user, service.get_owned(session, user, execution_id))
