import logging
from html import escape
from uuid import UUID

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.integrations.email.client import get_email_client
from app.modules.notifications.catalog import CATALOGUE
from app.modules.notifications.delivery import SEND_AFTER_COMMIT, send_after_commit
from app.modules.notifications.models import Notification
from app.modules.notifications.preferences import available_channels
from app.modules.users.models import User

logger = logging.getLogger(__name__)


def _masked_email(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}"


def notify(
    session: Session,
    user: User,
    type_key: str,
    event_key: str,
    context: dict[str, object] | None = None,
    channel: str = "email",
    to_email: str | None = None,
) -> Notification | None:
    kind = CATALOGUE.get(type_key)
    if kind is None:
        raise ValueError(f"Unknown notification type: {type_key}")
    if channel not in available_channels(get_settings()) or channel not in kind.channels:
        logger.debug("Notification channel unavailable for type %s", type_key)
        return None
    row = Notification(
        user_id=user.id,
        event_key=event_key,
        channel=channel,
        type=type_key,
        category=kind.category,
        recipient_email_masked=_masked_email(to_email or str(getattr(user, "email", "") or "")),
        template=kind.template,
        status="queued",
        payload=context or {},
    )
    statement = (
        insert(Notification)
        .values(
        user_id=user.id,
            event_key=event_key,
            channel=channel,
            type=type_key,
            category=kind.category,
            recipient_email_masked=_masked_email(to_email or user.email),
            template=kind.template,
            status="queued",
            payload=context or {},
        )
        .on_conflict_do_nothing(index_elements=["event_key", "channel"])
        .returning(Notification.id)
    )
    inserted_id = session.scalar(statement)
    if inserted_id is None:
        return None
    row.id = inserted_id
    session.flush()
    if channel == "email" and type_key in SEND_AFTER_COMMIT:
        # Delivered once this transaction commits; a rollback sends nothing.
        send_after_commit(session, row.id)
    return row


def queue_email(session: Session, user: User, event_key: str, template: str) -> Notification | None:
    """Compatibility shim for the existing auth/KYC callers; all sends use notify."""
    if template not in CATALOGUE:
        raise ValueError(f"Unknown notification type: {template}")
    return notify(session, user, template, event_key)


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


def send_password_reset(user: User, link: str, minutes: int, notification_id: UUID) -> None:
    """The reset link goes only into the email itself, never into the stored notification."""
    text = (
        f"Hi {user.first_name},\n\n"
        f"Use this link within {minutes} minutes to set a new PaySplit password:\n\n{link}\n\n"
        "If you didn't ask for this, you can ignore this email. Your password won't change."
    )
    html = (
        f"<p>Hi {escape(user.first_name)},</p>"
        f"<p>Use this link within {minutes} minutes to set a new PaySplit password:</p>"
        f'<p><a href="{escape(link)}">Reset your password</a></p>'
        "<p>If you didn't ask for this, you can ignore this email. Your password won't change.</p>"
    )
    try:
        get_email_client().send(
            user.email, "Reset your PaySplit password", html, text, str(notification_id)
        )
    except Exception:
        logger.exception("Password reset email failed (notification %s)", notification_id)
