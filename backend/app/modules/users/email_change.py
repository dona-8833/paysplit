"""Changing the sign-in email: a code goes to the new address, which must confirm it (FR-25)."""

import hmac
import logging
from datetime import timedelta
from uuid import UUID, uuid4

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import generate_code, hash_code, utc_now
from app.integrations.email.client import get_email_client
from app.modules.audit.service import record
from app.modules.auth.models import EmailChangeRequest
from app.modules.auth.service import queue_security_alert, sign_out_other_devices
from app.modules.users.models import User
from app.modules.users.repository import get_by_email

logger = logging.getLogger(__name__)

PURPOSE = "email_change"
MAX_ATTEMPTS = 5


def mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}"


def pending(session: Session, user: User) -> EmailChangeRequest | None:
    """The live request, if any: not used, cancelled, expired or locked by failed attempts."""
    return session.scalar(
        select(EmailChangeRequest)
        .where(
            EmailChangeRequest.user_id == user.id,
            EmailChangeRequest.used_at.is_(None),
            EmailChangeRequest.cancelled_at.is_(None),
            EmailChangeRequest.expires_at > utc_now(),
            EmailChangeRequest.failed_attempts < MAX_ATTEMPTS,
        )
        .order_by(EmailChangeRequest.created_at.desc())
    )


def _cancel_open(session: Session, user: User) -> int:
    result = session.execute(
        update(EmailChangeRequest)
        .where(
            EmailChangeRequest.user_id == user.id,
            EmailChangeRequest.used_at.is_(None),
            EmailChangeRequest.cancelled_at.is_(None),
        )
        .values(cancelled_at=utc_now())
    )
    return int(getattr(result, "rowcount", 0) or 0)


def start(session: Session, user: User, new_email: str, ip: str) -> tuple[EmailChangeRequest, str]:
    """
    Records a request and returns the code to send to the new address. Whether the new address
    is already taken isn't revealed here; confirming says so, once the person owns the inbox.
    """
    if new_email == user.email.lower():
        raise AppError(
            "VALIDATION_ERROR",
            "Check the highlighted fields.",
            422,
            fields={"new_email": "This is already your email address."},
        )
    _cancel_open(session, user)
    code = generate_code()
    request = EmailChangeRequest(
        id=uuid4(),
        user_id=user.id,
        new_email=new_email,
        code_hash=hash_code(user.id, PURPOSE, code),
        expires_at=utc_now() + timedelta(minutes=get_settings().email_change_code_ttl_minutes),
        failed_attempts=0,
    )
    session.add(request)
    session.flush()
    record(session, "email_change.requested", user.id, ip)
    # Goes to the current address, so its owner hears about it before anything changes.
    queue_security_alert(session, user, "email_change_requested")
    return request, code


def confirm(session: Session, user: User, code: str, ip: str, keep_family: UUID | None) -> None:
    request = session.scalar(
        select(EmailChangeRequest)
        .where(
            EmailChangeRequest.user_id == user.id,
            EmailChangeRequest.used_at.is_(None),
            EmailChangeRequest.cancelled_at.is_(None),
        )
        .order_by(EmailChangeRequest.created_at.desc())
        .with_for_update()
    )
    invalid = AppError("INVALID_OR_EXPIRED_CODE", "That code is invalid or has expired.", 400)
    if (
        request is None
        or request.expires_at <= utc_now()
        or request.failed_attempts >= MAX_ATTEMPTS
    ):
        raise invalid
    if not hmac.compare_digest(request.code_hash, hash_code(user.id, PURPOSE, code)):
        request.failed_attempts += 1
        record(session, "email_change.code_failed", user.id, ip)
        raise invalid
    taken = get_by_email(session, request.new_email)
    if taken is not None and taken.id != user.id:
        request.cancelled_at = utc_now()
        raise AppError("EMAIL_TAKEN", "That email address is already in use.", 409)
    request.used_at = utc_now()
    user.email = request.new_email
    # Proven just now by the code.
    user.email_verified_at = utc_now()
    sign_out_other_devices(session, user, keep_family)
    record(session, "email_change.confirmed", user.id, ip)
    queue_security_alert(session, user, "email_changed")


def cancel(session: Session, user: User, ip: str) -> None:
    if _cancel_open(session, user):
        record(session, "email_change.cancelled", user.id, ip)


def send_code(new_email: str, code: str, request_id: UUID) -> None:
    """Background task: the code goes only to the new address and is never stored in plain."""
    minutes = get_settings().email_change_code_ttl_minutes
    body = f"Your code to confirm this email address is {code}. It expires in {minutes} minutes."
    try:
        get_email_client().send(
            new_email,
            "Confirm your new PaySplit email",
            body,
            body,
            f"email_change:{request_id}",
        )
    except Exception:
        logger.exception("Email-change code failed to send (request %s)", request_id)
