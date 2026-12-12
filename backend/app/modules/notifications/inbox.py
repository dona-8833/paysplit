"""In-app notifications: the bell in the app's header and the unread banner.

An in-app notification is a `Notification` row on the `in_app` channel. It is delivered the moment
it is recorded (status `sent`); `read_at` says when the customer read it. The customer's switch
for a type on the in-app channel decides whether it is recorded at all.
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.notifications.catalog import CATALOGUE
from app.modules.notifications.models import Notification, NotificationPreference
from app.modules.notifications.preferences import IN_APP
from app.modules.notifications.service import notify
from app.modules.users.models import User


def _now() -> datetime:
    return datetime.now(UTC)


def wanted(session: Session, user: User, type_key: str) -> bool:
    kind = CATALOGUE[type_key]
    if kind.mandatory:
        return True
    preference = session.get(NotificationPreference, (user.id, type_key, IN_APP))
    return kind.default_enabled if preference is None else preference.enabled


def post(
    session: Session, user: User, type_key: str, event_key: str, context: dict[str, object]
) -> None:
    """Records an in-app notification unless the customer switched this type off. The caller
    commits; a repeated event key records nothing new."""
    if IN_APP not in CATALOGUE[type_key].channels or not wanted(session, user, type_key):
        return
    row = notify(session, user, type_key, event_key, context, channel=IN_APP)
    if row is not None:
        session.execute(
            update(Notification)
            .where(Notification.id == row.id)
            .values(status="sent", sent_at=_now())
        )


def _unread(user_id: UUID):  # type: ignore[no-untyped-def]
    return (
        Notification.user_id == user_id,
        Notification.channel == IN_APP,
        Notification.read_at.is_(None),
    )


def unread_count(session: Session, user_id: UUID) -> int:
    return session.scalar(select(func.count()).where(*_unread(user_id))) or 0


def mark_read(session: Session, user_id: UUID, notification_id: UUID) -> bool:
    """False when the notification isn't the customer's in-app notification."""
    row = session.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user_id,
            Notification.channel == IN_APP,
        )
    )
    if row is None:
        return False
    if row.read_at is None:
        row.read_at = _now()
    return True


def mark_all_read(session: Session, user_id: UUID) -> None:
    session.execute(update(Notification).where(*_unread(user_id)).values(read_at=_now()))


def item(row: Notification) -> dict[str, object]:
    """What the bell shows: a title, a sentence, the details and where tapping it goes."""
    kind = CATALOGUE.get(row.type)
    payload = row.payload or {}
    lines = payload.get("lines")
    return {
        "id": row.id,
        "type": row.type,
        "title": str(payload.get("title") or (kind.label if kind else row.type)),
        "message": str(payload.get("heading") or ""),
        "lines": lines if isinstance(lines, list) else [],
        "link": payload.get("link"),
        "created_at": row.created_at,
        "read": row.read_at is not None,
    }
