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
    text, html = _render(kind.subject, context)
    if TEN_DIGITS.search(text):
        row.status, row.last_error = "failed", "PII_GUARD"
        logger.error("Notification blocked by PII guard: %s %s", row.type, row.id)
        session.commit()
        return
    row.attempts += 1
    try:
        row.status = "sending"
        row.provider_message_id = get_email_client().send(
            user.email, kind.subject, html, text, str(row.id)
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


def _lines(context: dict[str, object]) -> list[tuple[str, str]]:
    """Labelled lines in order: `lines` when given (money emails), else the context's keys."""
    given = context.get("lines")
    if isinstance(given, list):
        return [(str(line[0]), str(line[1])) for line in given if len(line) == 2]
    return [
        (key.replace("_", " ").capitalize(), str(value))
        for key, value in context.items()
        if key != "heading"
    ]


def _render(subject: str, context: dict[str, object]) -> tuple[str, str]:
    """The plain-text and HTML bodies: a heading, then one spaced line per detail."""
    heading = str(context.get("heading") or "")
    lines = _lines(context)
    text = "\n\n".join(
        [subject, *([heading] if heading else []), *(f"{label}: {v}" for label, v in lines)]
        + ["PaySplit"]
    )
    intro = (
        f'<p style="margin:0 0 16px;color:#171918">{html_escape(heading)}</p>' if heading else ""
    )
    # Names in the context are the customer's own text: escape them for the HTML part.
    rows = "".join(
        '<tr><td style="padding:10px 0;color:#727272;border-bottom:1px solid #efefef">'
        f"{html_escape(label)}</td>"
        '<td style="padding:10px 0;text-align:right;color:#171918;font-weight:600;'
        f'border-bottom:1px solid #efefef">{html_escape(value)}</td></tr>'
        for label, value in lines
    )
    html = (
        '<html><body style="margin:0;padding:24px;background:#f6f7f9;'
        'font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px">'
        '<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;'
        'padding:24px">'
        f'<h1 style="margin:0 0 8px;font-size:20px;color:#171918">{html_escape(subject)}</h1>'
        f"{intro}"
        f'<table style="width:100%;border-collapse:collapse">{rows}</table>'
        '<p style="margin:24px 0 0;color:#727272;font-size:13px">PaySplit</p>'
        "</div></body></html>"
    )
    return text, html
