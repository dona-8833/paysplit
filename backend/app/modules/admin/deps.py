from collections.abc import Callable
from uuid import UUID

from fastapi import Depends, Header, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import request_ip
from app.core.exceptions import AppError
from app.core.security import decode_admin_access_token
from app.db.session import get_db
from app.modules.admin.common import (
    Permission,
    aware,
    forbidden,
    has_permission,
    require_allowed_ip,
    require_configured,
    utc_now,
)
from app.modules.admin.models import Admin
from app.modules.auth.models import RefreshSession

bearer = HTTPBearer(auto_error=False)

STEP_UP_HEADER = "X-Admin-Step-Up-Token"


def unauthenticated() -> AppError:
    return AppError("UNAUTHENTICATED", "Sign in to the admin console.", 401)


def session_is_live(session: Session, family: UUID) -> bool:
    current = session.scalar(
        select(RefreshSession)
        .where(
            RefreshSession.principal_type == "admin",
            RefreshSession.family_id == family,
            RefreshSession.revoked_at.is_(None),
        )
        .order_by(RefreshSession.created_at.desc())
        .limit(1)
    )
    return current is not None and aware(current.expires_at) > utc_now()


def require_admin(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: Session = Depends(get_db),
) -> Admin:
    require_configured()
    require_allowed_ip(request_ip(request))
    if credentials is None:
        raise unauthenticated()
    claims = decode_admin_access_token(credentials.credentials)
    if not claims:
        raise unauthenticated()
    try:
        admin = session.get(Admin, UUID(str(claims["sub"])))
        version = int(str(claims.get("tv", -1)))
        family = UUID(str(claims["sid"])) if claims.get("sid") else None
    except (KeyError, ValueError, TypeError):
        admin, version, family = None, -1, None
    if admin is None or admin.status != "active" or admin.token_version != version:
        raise unauthenticated()
    # Signing out (or the session's idle or absolute limit) ends the tokens issued under it.
    if family is None or not session_is_live(session, family):
        raise unauthenticated()
    request.state.admin_session_family = family
    return admin


def require_permission(permission: Permission) -> Callable[..., Admin]:
    def dependency(admin: Admin = Depends(require_admin)) -> Admin:
        if not has_permission(admin, permission):
            raise forbidden()
        return admin

    return dependency


def step_up_token(
    token: str | None = Header(default=None, alias=STEP_UP_HEADER),
) -> str | None:
    return token
