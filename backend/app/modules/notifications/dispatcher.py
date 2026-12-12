"""Idempotent notification delivery handler used by the job worker."""

import logging
import re
from datetime import UTC, datetime
from html import escape as html_escape

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.integrations.email.client import EmailDeliveryError, get_email_client
from app.modules.notifications.catalog import CATALOGUE
from app.modules.notifications.models import Notification, NotificationPreference
from app.modules.notifications.unsubscribe import unsubscribe_url
from app.modules.users.models import User

logger = logging.getLogger(__name__)
TEN_DIGITS = re.compile(r"\d{10,}")


def dispatch(session: Session, notification_id) -> None:
    row = session.scalar(
        select(Notification).where(Notification.id == notification_id).with_for_update()
    )
    if row is None or row.status in {"sent", "suppressed"}:
        return
    kind = CATALOGUE.get(row.type)
    user = session.get(User, row.user_id) if row.user_id else None
    if kind is None or user is None:
        row.status, row.suppressed_reason = "suppressed", "invalid_notification"
        session.commit()
        return
    if user.status == "closed" and row.type not in {"account_closure", "security_alert"}:
        row.status, row.suppressed_reason = "suppressed", "account_closed"
        session.commit()
        return
    preference = session.get(NotificationPreference, (user.id, row.type, row.channel))
    if not kind.mandatory and preference is not None and not preference.enabled:
        row.status, row.suppressed_reason = "suppressed", "user_preference"
        session.commit()
        return
    context = row.payload or {}
    text = body = _render_text(kind.subject, context)
    footer = "PaySplit"
    headers: dict[str, str] | None = None
    if not kind.mandatory:
        link = unsubscribe_url(user.id, row.type, row.channel)
        text = f"{text}\n\nUnsubscribe: {link}"
        footer = f'PaySplit · <a href="{html_escape(link)}">Unsubscribe</a>'
        headers = {"List-Unsubscribe": f"<{link}>"}
    # Names in the context are the customer's own text: escape them for the HTML part.
    main = html_escape(text).replace("\n", "<br>")
    html = f"<html><body><main>{main}</main><footer>{footer}</footer></body></html>"
    # Checked before the unsubscribe link is added: a signed token is not PII.
    if TEN_DIGITS.search(body):
        row.status, row.last_error = "failed", "PII_GUARD"
        logger.error("Notification blocked by PII guard: %s %s", row.type, row.id)
        session.commit()
        return
    row.attempts += 1
    try:
        row.status = "sending"
        row.provider_message_id = get_email_client().send(
            user.email, kind.subject, html, text, str(row.id), headers=headers
        )
        row.status, row.sent_at, row.last_error = "sent", datetime.now(UTC), None
    except EmailDeliveryError as error:
        row.last_error = str(error)[:500]
        row.status = (
            "failed"
            if row.attempts >= get_settings().notification_max_attempts
            or (error.status and 400 <= error.status < 500)
            else "queued"
        )
        if row.status == "queued":
            session.commit()
            raise
    except Exception as error:  # noqa: BLE001
        row.last_error = type(error).__name__
        row.status = (
            "failed" if row.attempts >= get_settings().notification_max_attempts else "queued"
        )
        if row.status == "queued":
            session.commit()
            raise
    session.commit()


def _render_text(subject: str, context: dict[str, object]) -> str:
    details = "\n".join(
        f"{key.replace('_', ' ').title()}: {value}" for key, value in context.items()
    )
    return f"{subject}\n\n{details}" if details else subject
