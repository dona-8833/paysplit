"""Step-up: the password confirmed again before changes that affect account security (FR-25).

POST /auth/step-up trades the password for a short-lived, single-use token. Protected requests
send it in the X-Step-Up-Token header; without a valid one they fail with 403 STEP_UP_REQUIRED and
the client asks for the password. Only the token's hash is stored.
"""

from datetime import timedelta

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_email_verified
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import new_refresh_token, refresh_hash, utc_now
from app.db.session import get_db
from app.modules.auth.models import AuthToken
from app.modules.users.models import User

STEP_UP_HEADER = "X-Step-Up-Token"
STEP_UP_PURPOSE = "step_up"


def step_up_required() -> AppError:
    return AppError("STEP_UP_REQUIRED", "Confirm your password to continue.", 403)


def issue(session: Session, user: User) -> tuple[str, int]:
    """A new step-up token for the user, and its lifetime in seconds."""
    ttl = get_settings().step_up_ttl_seconds
    token = new_refresh_token()
    session.add(
        AuthToken(
            user_id=user.id,
            purpose=STEP_UP_PURPOSE,
            token_hash=refresh_hash(token),
            expires_at=utc_now() + timedelta(seconds=ttl),
        )
    )
    return token, ttl


def consume(session: Session, user: User, token: str | None) -> None:
    """Uses up the user's step-up token, or raises 403 STEP_UP_REQUIRED."""
    if not token:
        raise step_up_required()
    row = session.scalar(
        select(AuthToken)
        .where(
            AuthToken.token_hash == refresh_hash(token),
            AuthToken.purpose == STEP_UP_PURPOSE,
            AuthToken.user_id == user.id,
        )
        .with_for_update()
    )
    if (
        row is None
        or row.used_at is not None
        or row.invalidated_at is not None
        or row.expires_at <= utc_now()
    ):
        raise step_up_required()
    row.used_at = utc_now()


def require_step_up(
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
    step_up_token: str | None = Header(default=None, alias=STEP_UP_HEADER, max_length=128),
) -> User:
    """Route dependency: the signed-in user, after spending their step-up token."""
    consume(session, user, step_up_token)
    return user


def step_up_token_header(
    step_up_token: str | None = Header(default=None, alias=STEP_UP_HEADER, max_length=128),
) -> str | None:
    """The raw header, for routes that only sometimes need step-up (e.g. a phone change)."""
    return step_up_token
