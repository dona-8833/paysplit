"""Authentication dependencies."""

from ipaddress import ip_address
from uuid import UUID

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.modules.users.eligibility import Action
from app.modules.users.models import User
from app.modules.users.policy import assert_allowed, check_financial_action
from app.modules.users.repository import get_by_id
from app.modules.users.service import get_eligibility

bearer = HTTPBearer(auto_error=False)


def current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Invalid access token")
    claims = decode_access_token(credentials.credentials)
    if not claims:
        raise HTTPException(status_code=401, detail="Invalid access token")
    token_version = -1
    try:
        user = get_by_id(session, UUID(str(claims["sub"])))
        token_version = int(str(claims.get("tv", -1)))
    except (ValueError, KeyError):
        user = None
    if user is None or user.status != "active" or user.token_version != token_version:
        raise HTTPException(status_code=401, detail="Invalid access token")
    return user


def current_session_family(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> UUID | None:
    """The refresh-token family the access token came from ("sid"); None for older tokens."""
    claims = decode_access_token(credentials.credentials) if credentials else None
    try:
        return UUID(str(claims["sid"])) if claims and claims.get("sid") else None
    except ValueError:
        return None


def require_email_verified(user: User = Depends(current_user)) -> User:
    if user.email_verified_at is None:
        from app.core.exceptions import AppError

        raise AppError("EMAIL_NOT_VERIFIED", "Email verification is required.", 403)
    return user


def request_ip(request: Request) -> str:
    host = request.client.host if request.client else "0.0.0.0"
    try:
        ip_address(host)
        return host
    except ValueError:
        return "0.0.0.0"


def require_capability(action: Action):
    def dependency(user: User = Depends(current_user), session: Session = Depends(get_db)) -> User:
        _, eligibility = get_eligibility(session, user)
        if not eligibility.allowed[action]:
            denial = eligibility.denials[action]
            from app.modules.audit.service import record

            record(
                session,
                "eligibility.denied",
                user.id,
                metadata={"action": action.value, "reason_code": denial.reason_code.value},
            )
            session.commit()
            from app.core.exceptions import AppError

            raise AppError(
                "ACTION_RESTRICTED",
                denial.message,
                403,
                details={
                    "action": action.value,
                    "reason_code": denial.reason_code.value,
                    "unlock_step": denial.unlock_step.value if denial.unlock_step else None,
                },
            )
        return user

    return dependency


def require_kyc_approved(
    user: User = Depends(require_capability(Action.activate_split_rule)),
) -> User:
    return user


def require_financial_action(action: Action):
    def dependency(user: User = Depends(current_user), session: Session = Depends(get_db)) -> User:
        assert_allowed(check_financial_action(session, user, action))
        return user

    return dependency
