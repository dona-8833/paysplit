"""Identity verification and KYC status routes."""

from uuid import UUID

from fastapi import APIRouter, Depends, Header, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_capability, require_email_verified
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.kyc import service
from app.modules.kyc.jurisdictions import enabled_jurisdiction
from app.modules.kyc.models import KycVerification
from app.modules.kyc.schemas import (
    KycConfigOut,
    KycMethodOut,
    KycSessionOut,
    KycSessionRequest,
    KycStatusOut,
)
from app.modules.salary_account import service as salary_service
from app.modules.users.eligibility import Action
from app.modules.users.models import User

router = APIRouter(prefix="/kyc", tags=["kyc"])


@router.get("/config", response_model=KycConfigOut)
def config(user: User = Depends(require_email_verified)) -> KycConfigOut:
    jurisdiction = enabled_jurisdiction(user.country_code or "")
    return KycConfigOut(
        methods=[
            KycMethodOut(
                key=item.key,
                label=item.label,
                description=item.description,
                region=item.region,
            )
            for item in jurisdiction.methods
        ]
        if jurisdiction
        else [],
        liveness_required=True,
    )


@router.get("/status", response_model=KycStatusOut)
def get_status(
    user: User = Depends(require_email_verified), session: Session = Depends(get_db)
) -> KycStatusOut:
    row = session.scalar(
        select(KycVerification)
        .where(KycVerification.user_id == user.id)
        .order_by(KycVerification.created_at.desc())
    )
    return KycStatusOut(**service.status_out(row))


@router.post("/status/refresh", response_model=KycStatusOut)
async def refresh_status(
    user: User = Depends(require_email_verified), session: Session = Depends(get_db)
) -> KycStatusOut:
    """Check again with the provider, e.g. while a verification is in review."""
    limiter.check(f"kyc-refresh:{user.id}", 20, 3600)
    row = await service.recheck(session, user)
    return KycStatusOut(**service.status_out(row))


@router.post("/sessions", response_model=KycSessionOut, status_code=status.HTTP_201_CREATED)
async def create_session(
    data: KycSessionRequest,
    user: User = Depends(require_capability(Action.start_kyc)),
    session: Session = Depends(get_db),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> KycSessionOut:
    limiter.check(f"kyc-session:{user.id}", 5, 3600)
    row = await service.create(session, user, data.method, data.id_number)
    session.commit()
    return KycSessionOut(
        verification_id=str(row.id),
        session_url=row.provider_session_url or "",
        expires_hint="15 minutes",
    )


@router.post("/sessions/{verification_id}/sync", response_model=KycStatusOut)
async def sync(
    verification_id: UUID,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> KycStatusOut:
    limiter.check(f"kyc-sync:{user.id}", 30, 3600)
    row = session.scalar(
        select(KycVerification).where(
            KycVerification.id == verification_id, KycVerification.user_id == user.id
        )
    )
    if row is None:
        raise AppError("NOT_FOUND", "Verification not found.", 404)
    row = await service.sync(session, row)
    session.commit()
    if row.overall_status == "approved":
        await salary_service.start_queued(session, user)
    return KycStatusOut(**service.status_out(row))
