"""One-click unsubscribe links for optional notification types (FR-24)."""

import time
from urllib.parse import urlencode
from uuid import UUID

import jwt

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.modules.notifications.catalog import CATALOGUE, NotificationType

_AUDIENCE = "paysplit-unsubscribe"
_ALGORITHM = "HS256"
# Long-lived on purpose: people unsubscribe from old emails. It can only turn one type off.
_TTL_SECONDS = 365 * 86400


def make_token(user_id: UUID, type_key: str, channel: str) -> str:
    now = int(time.time())
    payload = {
        "sub": str(user_id),
        "type": type_key,
        "ch": channel,
        "aud": _AUDIENCE,
        "iat": now,
        "exp": now + _TTL_SECONDS,
    }
    return jwt.encode(payload, get_settings().unsubscribe_token_secret, algorithm=_ALGORITHM)


def unsubscribe_url(user_id: UUID, type_key: str, channel: str) -> str:
    """The frontend page that confirms the unsubscribe."""
    query = urlencode({"token": make_token(user_id, type_key, channel)})
    return f"{get_settings().app_base_url.rstrip('/')}/notifications/unsubscribe?{query}"


def read_token(token: str) -> tuple[UUID, NotificationType, str]:
    """The user, type and channel the link is for. 400 UNSUBSCRIBE_LINK_INVALID otherwise."""
    invalid = AppError(
        "UNSUBSCRIBE_LINK_INVALID", "This unsubscribe link isn't valid or has expired.", 400
    )
    try:
        claims = jwt.decode(
            token,
            get_settings().unsubscribe_token_secret,
            algorithms=[_ALGORITHM],
            audience=_AUDIENCE,
            options={"require": ["sub", "type", "ch", "aud", "exp"]},
        )
        user_id = UUID(str(claims["sub"]))
    except (jwt.InvalidTokenError, ValueError):
        raise invalid from None
    kind = CATALOGUE.get(str(claims["type"]))
    channel = str(claims["ch"])
    # Mandatory types never get a link, and a forged one can't turn them off.
    if kind is None or kind.mandatory or channel not in kind.channels:
        raise invalid
    return user_id, kind, channel
