"""Security activity (FR-26): the account's own security events, from the audit log.

Only events about the signed-in person's account are shown, with outcomes worded for them. IPs
are masked and metadata is never passed through, so nothing sensitive leaves this module.
"""

import base64
import binascii
from dataclasses import dataclass
from datetime import datetime, timedelta
from ipaddress import IPv4Address, ip_address
from uuid import UUID

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.modules.audit.models import AuditLog
from app.modules.audit.schemas import SecurityActivityItem, SecurityActivityPage

WINDOW = timedelta(days=90)


@dataclass(frozen=True)
class Event:
    label: str
    category: str
    outcome: str = "success"


EVENTS: dict[str, Event] = {
    "auth.login_succeeded": Event("Signed in", "sign_in"),
    "auth.logged_out": Event("Signed out", "sign_in"),
    "auth.refresh_reuse_detected": Event(
        "An old sign-in was reused, so every device was signed out", "sign_in", "denied"
    ),
    "auth.email_verified": Event("Email address verified", "email"),
    "auth.password_changed": Event("Password changed", "password"),
    "auth.password_check_failed": Event("Wrong password entered", "password", "failed"),
    "auth.step_up": Event("Password confirmed for a sensitive change", "password"),
    "email_change.requested": Event("Email change started", "email"),
    "email_change.code_failed": Event("Wrong email change code entered", "email", "failed"),
    "email_change.confirmed": Event("Email address changed", "email"),
    "email_change.cancelled": Event("Email change cancelled", "email"),
    "profile.updated": Event("Profile details changed", "profile"),
    "beneficiary.created": Event("Beneficiary added", "beneficiary"),
    "beneficiary.updated": Event("Beneficiary details changed", "beneficiary"),
    "beneficiary.account_number_revealed": Event(
        "A beneficiary's account number was shown", "beneficiary"
    ),
    "account.closure_requested": Event("Account closure requested", "account"),
    "account.closure_cancelled": Event("Account closure cancelled", "account"),
    "account.closed": Event("Account closed", "account"),
}

# Failed sign-ins depend on why: a wrong password failed; a closed or disabled account was blocked.
LOGIN_FAILED = {
    "bad_password": Event("Sign-in with a wrong password", "sign_in", "failed"),
    "email_not_verified": Event("Sign-in before the email was verified", "sign_in", "denied"),
}
LOGIN_BLOCKED = Event("Sign-in blocked", "sign_in", "denied")

ACTIONS = [*EVENTS, "auth.login_failed"]


def describe(row: AuditLog) -> Event:
    if row.action == "auth.login_failed":
        reason = str((row.metadata_json or {}).get("reason", ""))
        return LOGIN_FAILED.get(reason, LOGIN_BLOCKED)
    return EVENTS[row.action]


def mask_ip(value: object) -> str | None:
    """Keeps the network part only: 102.89.*.* or 2c0f:f4c0:…"""
    if value is None:
        return None
    try:
        address = ip_address(str(value))
    except ValueError:
        return None
    if address.is_unspecified:
        return None
    if isinstance(address, IPv4Address):
        a, b, *_ = str(address).split(".")
        return f"{a}.{b}.*.*"
    groups = address.exploded.split(":")
    return f"{groups[0].lstrip('0') or '0'}:{groups[1].lstrip('0') or '0'}:…"


def encode_cursor(row: AuditLog) -> str:
    return base64.urlsafe_b64encode(f"{row.created_at.isoformat()}|{row.id}".encode()).decode()


def decode_cursor(cursor: str) -> tuple[datetime, int]:
    try:
        at, row_id = base64.urlsafe_b64decode(cursor.encode()).decode().split("|")
        return datetime.fromisoformat(at), int(row_id)
    except (ValueError, binascii.Error, UnicodeDecodeError):
        raise AppError("INVALID_CURSOR", "The page cursor is not valid.", 422) from None


def page(
    session: Session, user_id: UUID, now: datetime, cursor: str | None, limit: int
) -> SecurityActivityPage:
    query = select(AuditLog).where(
        AuditLog.target_id == user_id,
        AuditLog.action.in_(ACTIONS),
        AuditLog.created_at >= now - WINDOW,
    )
    if cursor:
        at, row_id = decode_cursor(cursor)
        query = query.where(
            or_(AuditLog.created_at < at, and_(AuditLog.created_at == at, AuditLog.id < row_id))
        )
    rows = list(
        session.scalars(
            query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit + 1)
        ).all()
    )
    more = len(rows) > limit
    rows = rows[:limit]
    items = []
    for row in rows:
        event = describe(row)
        items.append(
            SecurityActivityItem(
                id=str(row.id),
                action=row.action,
                label=event.label,
                category=event.category,
                outcome=event.outcome,
                at=row.created_at,
                ip_masked=mask_ip(row.ip),
                device=None,
            )
        )
    return SecurityActivityPage(
        items=items, next_cursor=encode_cursor(rows[-1]) if more and rows else None
    )
