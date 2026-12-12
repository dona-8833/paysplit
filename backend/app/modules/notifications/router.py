import base64
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.api.deps import request_ip, require_email_verified
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.audit.service import record
from app.modules.notifications import inbox
from app.modules.notifications.catalog import CATALOGUE
from app.modules.notifications.models import Notification, NotificationPreference
from app.modules.notifications.preferences import IN_APP, available_channels, view
from app.modules.notifications.schemas import NotificationPreferenceUpdate
from app.modules.notifications.unsubscribe import read_token
from app.modules.users.models import User

router = APIRouter(prefix="/me/notification-preferences", tags=["notifications"])
log_router = APIRouter(prefix="/me/notifications", tags=["notifications"])
# Public: the unsubscribe link in an email works without signing in.
public_router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def get_preferences(
    user: User = Depends(require_email_verified), session: Session = Depends(get_db)
):
    return view(session, user.id, get_settings())


@router.put("")
def update_preferences(
    data: NotificationPreferenceUpdate,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
):
    changes = []
    channels = available_channels(get_settings())
    for update in data.updates:
        kind = CATALOGUE.get(update.type)
        if kind is None:
            raise AppError("NOTIFICATION_TYPE_UNKNOWN", "Notification type is not recognised.", 422)
        if kind.mandatory:
            raise AppError("NOTIFICATION_MANDATORY", "This notification cannot be turned off.", 422)
        if update.channel not in channels or update.channel not in kind.channels:
            raise AppError("CHANNEL_UNAVAILABLE", "This notification channel is unavailable.", 422)
        row = session.get(NotificationPreference, (user.id, update.type, update.channel))
        before = kind.default_enabled if row is None else row.enabled
        if before == update.enabled:
            continue
        if row is None:
            row = NotificationPreference(
                user_id=user.id, type=update.type, channel=update.channel, enabled=update.enabled
            )
            session.add(row)
        else:
            row.enabled = update.enabled
        changes.append(
            {"type": update.type, "channel": update.channel, "from": before, "to": update.enabled}
        )
    if changes:
        record(session, "notification_preferences.updated", user.id, metadata={"changes": changes})
    session.commit()
    return view(session, user.id, get_settings())


def _encode_cursor(row: Notification) -> str:
    raw = f"{row.created_at.isoformat()}|{row.id}"
    return base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")


def _decode_cursor(cursor: str) -> tuple[datetime, UUID]:
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        created, row_id = raw.split("|", 1)
        return datetime.fromisoformat(created), UUID(row_id)
    except (ValueError, UnicodeDecodeError):
        raise AppError("INVALID_CURSOR", "That page link isn't valid.", 400) from None


def _type_label(type_key: str) -> str:
    kind = CATALOGUE.get(type_key)
    return kind.label if kind is not None else type_key


@log_router.get("")
def notification_log(
    cursor: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=20, ge=1, le=50),
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    """The user's notifications, newest first; `next_cursor` fetches the next page."""
    # What was sent by email (and later SMS); in-app notifications are the inbox below.
    statement = select(Notification).where(
        Notification.user_id == user.id, Notification.channel != IN_APP
    )
    if cursor:
        created, row_id = _decode_cursor(cursor)
        statement = statement.where(
            or_(
                Notification.created_at < created,
                and_(Notification.created_at == created, Notification.id < row_id),
            )
        )
    rows = session.scalars(
        statement.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit + 1)
    ).all()
    page = rows[:limit]
    return {
        "items": [
            {
                "id": row.id,
                "type": row.type,
                "type_label": _type_label(row.type),
                "channel": row.channel,
                "status": row.status,
                "created_at": row.created_at,
                "sent_at": row.sent_at,
            }
            for row in page
        ],
        "next_cursor": _encode_cursor(page[-1]) if len(rows) > limit else None,
    }


@log_router.get("/inbox")
def notification_inbox(
    cursor: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=20, ge=1, le=50),
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    """In-app notifications, newest first, with the unread count for the bell."""
    statement = select(Notification).where(
        Notification.user_id == user.id, Notification.channel == IN_APP
    )
    if cursor:
        created, row_id = _decode_cursor(cursor)
        statement = statement.where(
            or_(
                Notification.created_at < created,
                and_(Notification.created_at == created, Notification.id < row_id),
            )
        )
    rows = session.scalars(
        statement.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit + 1)
    ).all()
    page = rows[:limit]
    return {
        "items": [inbox.item(row) for row in page],
        "next_cursor": _encode_cursor(page[-1]) if len(rows) > limit else None,
        "unread_count": inbox.unread_count(session, user.id),
    }


@log_router.get("/unread-count")
def notification_unread_count(
    user: User = Depends(require_email_verified), session: Session = Depends(get_db)
) -> dict[str, int]:
    return {"unread_count": inbox.unread_count(session, user.id)}


@log_router.post("/read-all")
def read_all_notifications(
    user: User = Depends(require_email_verified), session: Session = Depends(get_db)
) -> dict[str, int]:
    inbox.mark_all_read(session, user.id)
    session.commit()
    return {"unread_count": 0}


@log_router.post("/{notification_id}/read")
def read_notification(
    notification_id: UUID,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> dict[str, int]:
    if not inbox.mark_read(session, user.id, notification_id):
        raise AppError("NOTIFICATION_NOT_FOUND", "That notification wasn't found.", 404)
    session.commit()
    return {"unread_count": inbox.unread_count(session, user.id)}


@public_router.get("/unsubscribe")
def unsubscribe_preview(
    token: str = Query(min_length=1, max_length=2000), session: Session = Depends(get_db)
) -> dict[str, object]:
    """What the link turns off, and whether it's on now. Changes nothing."""
    user_id, kind, channel = read_token(token)
    if session.get(User, user_id) is None:
        raise AppError(
            "UNSUBSCRIBE_LINK_INVALID", "This unsubscribe link isn't valid or has expired.", 400
        )
    row = session.get(NotificationPreference, (user_id, kind.key, channel))
    enabled = kind.default_enabled if row is None else row.enabled
    return {"type_label": kind.label, "channel": channel, "enabled": enabled}


@public_router.post("/unsubscribe")
def unsubscribe(
    request: Request,
    token: str = Query(min_length=1, max_length=2000),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    """Turns one optional type off on one channel. Repeating it is harmless."""
    user_id, kind, channel = read_token(token)
    limiter.check(f"unsubscribe:ip:{request_ip(request)}", 30, 3600)
    if session.get(User, user_id) is None:
        raise AppError(
            "UNSUBSCRIBE_LINK_INVALID", "This unsubscribe link isn't valid or has expired.", 400
        )
    row = session.get(NotificationPreference, (user_id, kind.key, channel))
    before = kind.default_enabled if row is None else row.enabled
    if row is None:
        session.add(
            NotificationPreference(user_id=user_id, type=kind.key, channel=channel, enabled=False)
        )
    else:
        row.enabled = False
    if before:
        record(
            session,
            "notification_preferences.updated",
            user_id,
            request_ip(request),
            {
                "changes": [{"type": kind.key, "channel": channel, "from": True, "to": False}],
                "source": "unsubscribe_link",
            },
        )
    session.commit()
    return {"type_label": kind.label, "enabled": False}
