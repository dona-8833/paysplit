"""Admin sign-in, sessions, step-up, password reset and invites (FR-29).

Sign-in is email and password only: the admin set in the environment (ADMIN_BOOTSTRAP_EMAIL and
ADMIN_BOOTSTRAP_PASSWORD) is checked against those values every time. Sessions end after
ADMIN_SESSION_IDLE_MINUTES without a refresh and ADMIN_SESSION_MAX_HOURS after sign-in, whatever
happens. Tokens are stored only as hashes, and no secret is ever logged.
"""

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta
from html import escape
from uuid import UUID, uuid4

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.core.security import (
    create_admin_access_token,
    hash_password,
    new_refresh_token,
    refresh_hash,
    verify_password,
)
from app.integrations.email.client import EmailDeliveryError, get_email_client
from app.modules.admin.common import (
    aware,
    mask_email,
    new_token,
    record,
    token_hash,
    utc_now,
)
from app.modules.admin.models import Admin, AdminToken
from app.modules.auth.models import RefreshSession

logger = logging.getLogger(__name__)

INVALID_CREDENTIALS = ("INVALID_CREDENTIALS", "The email or password is incorrect.", 401)
INVALID_PASSWORD = ("INVALID_PASSWORD", "That password isn't right.", 401)
SESSION_EXPIRED = ("SESSION_EXPIRED", "Your admin session has ended. Sign in again.", 401)
RESET_LINK_INVALID = ("RESET_LINK_INVALID", "This reset link isn't valid or has expired.", 400)
INVITE_LINK_INVALID = ("INVITE_LINK_INVALID", "This invite link isn't valid or has expired.", 400)

_dummy_hash: str | None = None


def _equalise_timing(password: str) -> None:
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = hash_password("paysplit-admin-timing-equaliser")
    verify_password(password, _dummy_hash)


# --- Single-use tokens -------------------------------------------------------------------------


def _issue_token(
    session: Session, admin: Admin, purpose: str, ttl: timedelta
) -> tuple[str, AdminToken]:
    """A new token; earlier unused tokens of the same purpose for this admin stop working."""
    now = utc_now()
    session.execute(
        update(AdminToken)
        .where(
            AdminToken.admin_id == admin.id,
            AdminToken.purpose == purpose,
            AdminToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw = new_token()
    row = AdminToken(
        admin_id=admin.id,
        purpose=purpose,
        token_hash=token_hash(purpose, raw),
        expires_at=now + ttl,
        created_at=now,
    )
    session.add(row)
    session.flush()
    return raw, row


def _find_token(session: Session, purposes: tuple[str, ...], raw: str | None) -> AdminToken | None:
    if not raw:
        return None
    for purpose in purposes:
        row = session.scalar(
            select(AdminToken).where(AdminToken.token_hash == token_hash(purpose, raw))
        )
        if row is not None and row.purpose == purpose:
            if row.used_at is not None or aware(row.expires_at) <= utc_now():
                return None
            return row
    return None


# --- Passwords ---------------------------------------------------------------------------------


def check_new_password(admin: Admin, new_password: str, confirm_password: str) -> None:
    """No strength rules for admin passwords: only that one is given and both entries match."""
    if not new_password:
        message = "Enter a password."
        raise AppError("WEAK_PASSWORD", message, 422, fields={"new_password": message})
    if new_password != confirm_password:
        message = "The passwords don't match."
        raise AppError("PASSWORD_MISMATCH", message, 422, fields={"confirm_password": message})


def _set_password(session: Session, admin: Admin, new_password: str) -> None:
    admin.password_hash = hash_password(new_password)
    admin.password_changed_at = utc_now()
    admin.token_version += 1
    admin.failed_sign_in_count = 0
    admin.locked_until = None
    admin.updated_at = utc_now()


# --- Sessions ----------------------------------------------------------------------------------


@dataclass
class IssuedSession:
    access_token: str
    expires_in: int
    refresh_token: str
    family_id: UUID
    absolute_expires_at: datetime


def issue_session(
    session: Session,
    admin: Admin,
    ip: str | None,
    user_agent: str | None,
    family_id: UUID | None = None,
    absolute_expires_at: datetime | None = None,
) -> IssuedSession:
    now = utc_now()
    family = family_id or uuid4()
    ends = absolute_expires_at or now + timedelta(hours=get_settings().admin_session_max_hours)
    access, expires = create_admin_access_token(admin.id, admin.role, admin.token_version, family)
    refresh = new_refresh_token()
    session.add(
        RefreshSession(
            principal_type="admin",
            principal_id=admin.id,
            token_hash=refresh_hash(refresh),
            family_id=family,
            expires_at=ends,
            ip=ip,
            user_agent=(user_agent or "")[:512] or None,
            created_at=now,
        )
    )
    session.flush()
    return IssuedSession(access, expires, refresh, family, ends)


def current_session(session: Session, family: UUID) -> RefreshSession | None:
    return session.scalar(
        select(RefreshSession)
        .where(
            RefreshSession.principal_type == "admin",
            RefreshSession.family_id == family,
            RefreshSession.revoked_at.is_(None),
        )
        .order_by(RefreshSession.created_at.desc())
        .limit(1)
    )


def _revoke_family(session: Session, family_id: UUID) -> None:
    session.execute(
        update(RefreshSession)
        .where(
            RefreshSession.principal_type == "admin",
            RefreshSession.family_id == family_id,
            RefreshSession.revoked_at.is_(None),
        )
        .values(revoked_at=utc_now())
    )


def revoke_all_sessions(session: Session, admin: Admin, keep_family: UUID | None = None) -> None:
    query = update(RefreshSession).where(
        RefreshSession.principal_type == "admin",
        RefreshSession.principal_id == admin.id,
        RefreshSession.revoked_at.is_(None),
    )
    if keep_family is not None:
        query = query.where(RefreshSession.family_id != keep_family)
    session.execute(query.values(revoked_at=utc_now()))


def _find_refresh(session: Session, token: str | None) -> RefreshSession | None:
    if not token:
        return None
    return session.scalar(
        select(RefreshSession).where(
            RefreshSession.token_hash == refresh_hash(token),
            RefreshSession.principal_type == "admin",
        )
    )


def refresh(
    session: Session, token: str | None, ip: str, user_agent: str | None
) -> tuple[Admin, IssuedSession]:
    """Rotates the refresh token. A reused token ends the whole session (it was copied)."""
    current = _find_refresh(session, token)
    if current is None:
        raise AppError(*SESSION_EXPIRED)
    now = utc_now()
    if current.revoked_at is not None:
        _revoke_family(session, current.family_id)
        record(session, "admin.refresh_reuse_detected", current.principal_id, ip)
        raise AppError(*SESSION_EXPIRED)
    idle = timedelta(minutes=get_settings().admin_session_idle_minutes)
    if aware(current.expires_at) <= now or aware(current.created_at) + idle <= now:
        _revoke_family(session, current.family_id)
        record(session, "admin.session_expired", current.principal_id, ip)
        raise AppError(*SESSION_EXPIRED)
    admin = session.get(Admin, current.principal_id)
    if admin is None or admin.status != "active":
        _revoke_family(session, current.family_id)
        raise AppError(*SESSION_EXPIRED)
    current.revoked_at = now
    issued = issue_session(
        session, admin, ip, user_agent, current.family_id, aware(current.expires_at)
    )
    return admin, issued


def sign_out(session: Session, token: str | None, family: UUID | None, ip: str) -> None:
    """Ends this session. Idempotent: an unknown or already-ended session is fine."""
    current = _find_refresh(session, token)
    family_id = current.family_id if current is not None else family
    if family_id is None:
        return
    _revoke_family(session, family_id)
    admin_id = current.principal_id if current is not None else None
    record(session, "admin.signed_out", admin_id, ip)


# --- Sign-in -----------------------------------------------------------------------------------


def _lockout_error(admin: Admin) -> AppError:
    assert admin.locked_until is not None
    wait = max(1, int((aware(admin.locked_until) - utc_now()).total_seconds()))
    return AppError(
        "ADMIN_LOCKED",
        "Too many attempts. Try again later.",
        423,
        headers={"Retry-After": str(wait)},
        details={"retry_after_seconds": wait},
    )


def sign_in(
    session: Session, email: str, password: str, ip: str, user_agent: str | None
) -> tuple[Admin, IssuedSession]:
    """Email and password, straight to a session. Failures are recorded; the caller commits them."""
    limiter.check(f"admin-sign-in:ip:{ip}", 20, 300)
    limiter.check(f"admin-sign-in:email:{email.lower()}", 10, 300)
    settings = get_settings()
    admin = session.scalar(select(Admin).where(Admin.email == email.strip().lower()))
    admin = env_admin(session, email, admin)
    if admin is None or admin.password_hash is None:
        _equalise_timing(password)
        record(session, "admin.sign_in_failed", None, ip, target_id=None)
        raise AppError(*INVALID_CREDENTIALS)
    if admin.locked_until is not None and aware(admin.locked_until) > utc_now():
        record(session, "admin.sign_in_locked", admin.id, ip)
        raise _lockout_error(admin)
    if not verify_password(password, admin.password_hash):
        admin.failed_sign_in_count += 1
        record(session, "admin.sign_in_failed", admin.id, ip)
        if admin.failed_sign_in_count >= settings.admin_lockout_threshold:
            admin.failed_sign_in_count = 0
            admin.locked_until = utc_now() + timedelta(minutes=settings.admin_lockout_minutes)
            record(session, "admin.locked", admin.id, ip)
            raise _lockout_error(admin)
        raise AppError(*INVALID_CREDENTIALS)
    if admin.status != "active":
        record(session, "admin.sign_in_failed", admin.id, ip, metadata={"reason": admin.status})
        raise AppError(*INVALID_CREDENTIALS)
    admin.failed_sign_in_count = 0
    admin.locked_until = None
    admin.last_sign_in_at = utc_now()
    issued = issue_session(session, admin, ip, user_agent)
    record(session, "admin.signed_in", admin.id, ip)
    return admin, issued


def env_admin(session: Session, email: str, admin: Admin | None) -> Admin | None:
    """The admin whose login is set in the environment (ADMIN_BOOTSTRAP_EMAIL/_PASSWORD).

    Checked on every sign-in: the row is created if missing, and its stored password is brought
    in line with ADMIN_BOOTSTRAP_PASSWORD, so changing the env value changes the password.
    The password itself is never logged.
    """
    settings = get_settings()
    wanted = settings.admin_bootstrap_email.strip().lower()
    password = settings.admin_bootstrap_password
    if not wanted or not password:
        if admin is None:
            logger.warning(
                "Admin sign-in for an unknown email, and ADMIN_BOOTSTRAP_EMAIL or "
                "ADMIN_BOOTSTRAP_PASSWORD is not set"
            )
        return admin
    if email.strip().lower() != wanted:
        return admin
    if admin is None:
        admin = Admin(
            email=wanted,
            first_name=settings.admin_bootstrap_first_name[:50] or "PaySplit",
            last_name=settings.admin_bootstrap_last_name[:50] or "Admin",
            role=settings.admin_bootstrap_role,
            status="active",
            token_version=0,
            failed_sign_in_count=0,
        )
        session.add(admin)
        record(session, "admin.bootstrapped", None, None)
    if admin.password_hash is None or not verify_password(password, admin.password_hash):
        admin.password_hash = hash_password(password)
        admin.password_changed_at = utc_now()
    admin.status = "active"
    session.flush()
    return admin


# --- Step-up -----------------------------------------------------------------------------------


def step_up(session: Session, admin: Admin, password: str, ip: str) -> tuple[str, int]:
    limiter.check(f"admin-step-up:{admin.id}", 10, 300)
    if admin.password_hash is None or not verify_password(password, admin.password_hash):
        record(session, "admin.step_up_failed", admin.id, ip, metadata={"reason": "password"})
        raise AppError(*INVALID_PASSWORD, fields={"password": "That password isn't right."})
    ttl = get_settings().admin_step_up_ttl_seconds
    raw, _ = _issue_token(session, admin, "step_up", timedelta(seconds=ttl))
    record(session, "admin.step_up", admin.id, ip)
    return raw, ttl


def consume_step_up(session: Session, admin: Admin, raw: str | None) -> None:
    row = _find_token(session, ("step_up",), raw)
    if row is None or row.admin_id != admin.id:
        raise AppError("ADMIN_STEP_UP_REQUIRED", "Confirm your password to continue.", 403)
    row.used_at = utc_now()


# --- Password reset and invites ----------------------------------------------------------------


def _link(path: str, raw: str) -> str:
    # The token goes in the fragment, which browsers never send to a server or in a Referer.
    return f"{get_settings().app_base_url.rstrip('/')}{path}#token={raw}"


def _send(to: str, subject: str, lines: list[str], link: str, key: str) -> None:
    text = "\n\n".join([*lines, link, "If you didn't expect this email, you can ignore it."])
    html = "".join(f"<p>{escape(line)}</p>" for line in lines) + (
        f'<p><a href="{escape(link)}">{escape(link)}</a></p>'
        "<p>If you didn't expect this email, you can ignore it.</p>"
    )
    try:
        get_email_client().send(to, subject, html, text, key)
    except EmailDeliveryError:
        logger.exception("Admin email failed to send (%s)", key.split(":")[0])


def forgot_password(session: Session, email: str, ip: str) -> None:
    """Always looks the same to the caller; only an active admin gets a link."""
    limiter.check(f"admin-forgot:ip:{ip}", 10, 3600)
    limiter.check(f"admin-forgot:email:{email.lower()}", 3, 3600)
    admin = session.scalar(select(Admin).where(Admin.email == email.strip().lower()))
    if admin is None or admin.status != "active":
        record(session, "admin.reset_requested_unknown", None, ip, target_id=None)
        return
    minutes = get_settings().admin_reset_ttl_minutes
    raw, row = _issue_token(session, admin, "reset_password", timedelta(minutes=minutes))
    record(session, "admin.reset_requested", admin.id, ip)
    _send(
        admin.email,
        "Reset your PaySplit Admin password",
        [
            f"Hi {admin.first_name},",
            f"Use this link within {minutes} minutes to set a new admin password.",
        ],
        _link("/admin/reset-password", raw),
        f"admin_reset:{row.id}",
    )


def _reset_token(session: Session, raw: str) -> tuple[AdminToken, Admin]:
    row = _find_token(session, ("reset_password",), raw)
    admin = session.get(Admin, row.admin_id) if row is not None else None
    if row is None or admin is None or admin.status != "active":
        raise AppError(*RESET_LINK_INVALID)
    return row, admin


def check_reset(session: Session, raw: str) -> dict[str, object]:
    _, admin = _reset_token(session, raw)
    return {"valid": True, "email_masked": mask_email(admin.email)}


def reset_password(
    session: Session,
    raw: str,
    new_password: str,
    confirm_password: str,
    ip: str,
) -> None:
    limiter.check(f"admin-reset:ip:{ip}", 20, 3600)
    row, admin = _reset_token(session, raw)
    check_new_password(admin, new_password, confirm_password)
    row.used_at = utc_now()
    _set_password(session, admin, new_password)
    revoke_all_sessions(session, admin)
    record(session, "admin.password_reset", admin.id, ip)


def invite(
    session: Session, email: str, first_name: str, last_name: str, role: str
) -> tuple[Admin, str]:
    """Creates (or re-invites) an admin and emails the link. Returns the link for the CLI."""
    if role not in {"admin", "support"}:
        raise ValueError("role must be admin or support")
    admin = session.scalar(select(Admin).where(Admin.email == email.strip().lower()))
    if admin is None:
        admin = Admin(
            email=email.strip().lower(),
            first_name=first_name,
            last_name=last_name,
            role=role,
            status="invited",
            token_version=0,
            failed_sign_in_count=0,
        )
        session.add(admin)
        session.flush()
    elif admin.status != "invited":
        raise ValueError("That admin has already accepted an invite.")
    hours = get_settings().admin_invite_ttl_hours
    raw, row = _issue_token(session, admin, "invite", timedelta(hours=hours))
    record(session, "admin.invited", None, None, target_id=admin.id, metadata={"role": role})
    link = _link("/admin/accept-invite", raw)
    _send(
        admin.email,
        "You're invited to PaySplit Admin",
        [
            f"Hi {admin.first_name},",
            f"You've been invited to the PaySplit admin console. Use this link within {hours} "
            "hours to set your password.",
        ],
        link,
        f"admin_invite:{row.id}",
    )
    return admin, link


def accept_invite(
    session: Session, raw: str, new_password: str, confirm_password: str, ip: str
) -> None:
    """Sets the password and activates the admin, who then signs in as usual."""
    limiter.check(f"admin-invite:ip:{ip}", 20, 3600)
    row = _find_token(session, ("invite",), raw)
    admin = session.get(Admin, row.admin_id) if row is not None else None
    if row is None or admin is None or admin.status != "invited":
        raise AppError(*INVITE_LINK_INVALID)
    check_new_password(admin, new_password, confirm_password)
    row.used_at = utc_now()
    _set_password(session, admin, new_password)
    admin.status = "active"
    record(session, "admin.invite_accepted", admin.id, ip)


# --- Own account -------------------------------------------------------------------------------


def change_password(
    session: Session,
    admin: Admin,
    family: UUID,
    current_password: str,
    new_password: str,
    confirm_password: str,
    ip: str,
) -> tuple[str, int]:
    """New password; other sessions end, this one carries on with a new access token."""
    limiter.check(f"admin-password:{admin.id}", 10, 300)
    if admin.password_hash is None or not verify_password(current_password, admin.password_hash):
        record(session, "admin.password_change_failed", admin.id, ip)
        raise AppError(*INVALID_PASSWORD, fields={"current_password": "That password isn't right."})
    check_new_password(admin, new_password, confirm_password)
    _set_password(session, admin, new_password)
    revoke_all_sessions(session, admin, keep_family=family)
    record(session, "admin.password_changed", admin.id, ip)
    return create_admin_access_token(admin.id, admin.role, admin.token_version, family)
