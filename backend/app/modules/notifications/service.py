import logging
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.integrations.email.client import get_email_client
from app.modules.notifications.models import Notification
from app.modules.users.models import User

logger = logging.getLogger(__name__)


def queue_email(session: Session, user: User, event_key: str, template: str) -> Notification | None:
    if session.scalar(select(Notification).where(Notification.event_key == event_key)) is not None:
        return None
    row = Notification(
        user_id=user.id, event_key=event_key, channel="email", template=template, status="queued"
    )
    session.add(row)
    session.flush()
    return row


def send_verification_code(user: User, code: str, notification_id: UUID) -> None:
    client = get_email_client()
    try:
        result = client.send(
            user.email,
            "Verify your PaySplit email",
            f"Your verification code is {code}. It expires in 15 minutes.",
            f"Your verification code is {code}. It expires in 15 minutes.",
            str(notification_id),
        )
        # Delivery state is updated by the caller's short-lived background session in production.
        _ = result
    except Exception:
        # Registration must not fail because email did; log so a misconfiguration is visible.
        logger.exception("Verification email failed (notification %s)", notification_id)


def send_account_exists(user: User, notification_id: UUID) -> None:
    try:
        get_email_client().send(
            user.email,
            "Your PaySplit account",
            "You already have a PaySplit account. Please sign in or reset your password.",
            "You already have a PaySplit account. Please sign in or reset your password.",
            str(notification_id),
        )
    except Exception:
        logger.exception("Account-exists email failed (notification %s)", notification_id)
