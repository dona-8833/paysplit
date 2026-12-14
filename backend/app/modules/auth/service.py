import hashlib
import hmac
import secrets
from datetime import timedelta
from uuid import UUID, uuid4

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import (
    create_access_token,
    generate_code,
    hash_code,
    hash_password,
    new_refresh_token,
    refresh_hash,
    utc_now,
    verify_password,
)
from app.modules.audit.service import record
from app.modules.auth.models import AuthToken, RefreshSession
from app.modules.auth.schemas import RegisterRequest
from app.modules.demo import service as demo
from app.modules.notifications import inbox
from app.modules.notifications.service import notify, queue_email
from app.modules.users.models import User
from app.modules.users.repository import get_by_email, get_by_id


def register(
    session: Session, data: RegisterRequest, ip: str
) -> tuple[User, AuthToken | None, str | None]:
    user = get_by_email(session, str(data.email).lower())
    duplicate = user is not None
    if user is None:
        user = User(
            email=str(data.email).lower(),
            first_name=data.first_name,
            last_name=data.last_name,
            password_hash=hash_password(data.password),
        )
        session.add(user)
        try:
            session.flush()
        except Exception:
            session.rollback()
            # Someone registered the same email at the same moment: carry on with that account.
            existing = get_by_email(session, str(data.email).lower())
            if existing is None:
                raise
            user = existing
            duplicate = True
    if user.email_verified_at is not None:
        record(session, "auth.registration_duplicate", user.id, ip)
        notification = queue_email(
            session, user, f"account_exists:{user.id}:{utc_now():%Y-%m-%d-%H}", "account_exists"
        )
        return user, None, "exists" if notification else None
    if duplicate:
        user.first_name, user.last_name, user.password_hash = (
            data.first_name,
            data.last_name,
            hash_password(data.password),
        )
    session.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user.id,
            AuthToken.purpose == "verify_email",
            AuthToken.used_at.is_(None),
            AuthToken.invalidated_at.is_(None),
        )
        .values(invalidated_at=utc_now())
    )
    code = demo.code_for(user) or generate_code()
    token = AuthToken(
        user_id=user.id,
        purpose="verify_email",
        token_hash=hash_code(user.id, "verify_email", code),
        expires_at=utc_now() + timedelta(minutes=get_settings().email_code_ttl_minutes),
    )
    session.add(token)
    session.flush()
    notification = queue_email(session, user, f"verify_email:{token.id}", "verify_email")
    record(session, "auth.registration_duplicate" if duplicate else "auth.registered", user.id, ip)
    return user, token, code if notification else None


def verify(session: Session, email: str, code: str, ip: str) -> tuple[User, str, int, str]:
    user = get_by_email(session, email.lower())
    token: AuthToken | None = None
    if user is not None:
        token = session.scalar(
            select(AuthToken)
            .where(
                AuthToken.user_id == user.id,
                AuthToken.purpose == "verify_email",
                AuthToken.used_at.is_(None),
                AuthToken.invalidated_at.is_(None),
            )
            .order_by(AuthToken.created_at.desc())
        )
    now = utc_now()
    valid = (
        user is not None
        and user.email_verified_at is None
        and token is not None
        and token.expires_at > now
        and hmac.compare_digest(token.token_hash, hash_code(user.id, "verify_email", code))
    )
    if not valid or user is None or token is None:
        if token and user and user.email_verified_at is None and token.expires_at > now:
            token.failed_attempts += 1
            if token.failed_attempts >= 5:
                token.invalidated_at = now
        record(session, "auth.verification_failed", user.id if user else None, ip)
        raise AppError(
            "INVALID_OR_EXPIRED_CODE", "The verification code is invalid or expired.", 400
        )
    user.email_verified_at = now
    token.used_at = now
    if getattr(user, "email", None):
        notify(
            session,
            user,
            "welcome",
            f"welcome:{user.id}",
            {
                "heading": "Your email is verified. Finish setting up to start splitting "
                "your salary."
            },
        )
    record(session, "auth.email_verified", user.id, ip)
    access, expires, refresh = issue_session(session, user, ip)
    return user, access, expires, refresh


def resend(session: Session, user: User) -> tuple[AuthToken, str]:
    session.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user.id,
            AuthToken.purpose == "verify_email",
            AuthToken.used_at.is_(None),
            AuthToken.invalidated_at.is_(None),
        )
        .values(invalidated_at=utc_now())
    )
    code = demo.code_for(user) or generate_code()
    token = AuthToken(
        user_id=user.id,
        purpose="verify_email",
        token_hash=hash_code(user.id, "verify_email", code),
        expires_at=utc_now() + timedelta(minutes=get_settings().email_code_ttl_minutes),
    )
    session.add(token)
    session.flush()
    queue_email(session, user, f"verify_email:{token.id}", "verify_email")
    record(session, "auth.verification_resent", user.id)
    return token, code


# --- Sessions: login, refresh rotation, logout -------------------------------------------------

INVALID_CREDENTIALS = ("INVALID_CREDENTIALS", "The email or password is incorrect.", 401)
INVALID_REFRESH = ("INVALID_REFRESH_TOKEN", "Your session has ended. Please sign in again.", 401)

_dummy_hash: str | None = None


def _equalise_timing(password: str) -> None:
    """Spend the same Argon2 time for unknown emails, so timing doesn't reveal accounts."""
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = hash_password("paysplit-timing-equaliser")
    verify_password(password, _dummy_hash)


def issue_session(
    session: Session,
    user: User,
    ip: str | None,
    user_agent: str | None = None,
    family_id: UUID | None = None,
) -> tuple[str, int, str]:
    """New access token, plus a refresh token stored only as a hash: (access, ttl, refresh)."""
    family = family_id or uuid4()
    access, expires = create_access_token(user.id, user.token_version, family)
    refresh = new_refresh_token()
    session.add(
        RefreshSession(
            principal_type="user",
            principal_id=user.id,
            token_hash=refresh_hash(refresh),
            family_id=family,
            expires_at=utc_now() + timedelta(days=get_settings().refresh_token_ttl_days),
            ip=ip,
            user_agent=(user_agent or "")[:512] or None,
        )
    )
    return access, expires, refresh


def login(
    session: Session, email: str, password: str, ip: str, user_agent: str | None
) -> tuple[User, str, int, str]:
    demo.ensure_account(session, email, password)
    user = get_by_email(session, email.lower())
    if user is None:
        _equalise_timing(password)
        record(session, "auth.login_failed", None, ip, {"reason": "unknown_email"})
        raise AppError(*INVALID_CREDENTIALS)
    if not verify_password(password, user.password_hash):
        record(session, "auth.login_failed", user.id, ip, {"reason": "bad_password"})
        raise AppError(*INVALID_CREDENTIALS)
    # Past this point the password was right, so naming the account's state reveals nothing new.
    if user.status == "closed":
        record(session, "auth.login_failed", user.id, ip, {"reason": "account_closed"})
        raise AppError(
            "ACCOUNT_CLOSED", "This account is closed. Contact support if you need help.", 403
        )
    if user.status != "active":
        record(session, "auth.login_failed", user.id, ip, {"reason": f"account_{user.status}"})
        raise AppError("ACCOUNT_DISABLED", "This account is not active. Contact support.", 403)
    if user.email_verified_at is None:
        record(session, "auth.login_failed", user.id, ip, {"reason": "email_not_verified"})
        raise AppError("EMAIL_NOT_VERIFIED", "Verify your email to sign in.", 403)
    access, expires, refresh = issue_session(session, user, ip, user_agent)
    record(session, "auth.login_succeeded", user.id, ip)
    return user, access, expires, refresh


def _find_refresh(session: Session, token: str | None) -> RefreshSession | None:
    if not token:
        return None
    return session.scalar(
        select(RefreshSession).where(
            RefreshSession.token_hash == refresh_hash(token),
            RefreshSession.principal_type == "user",
        )
    )


def _revoke_family(session: Session, family_id: UUID) -> None:
    session.execute(
        update(RefreshSession)
        .where(RefreshSession.family_id == family_id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=utc_now())
    )


def refresh(
    session: Session, token: str | None, ip: str, user_agent: str | None
) -> tuple[User, str, int, str]:
    """
    Rotates the refresh token: the presented one is revoked and a new one issued in the same family.
    Presenting an already-revoked token means it was copied, so the whole family is revoked.
    """
    current = _find_refresh(session, token)
    if current is None:
        raise AppError(*INVALID_REFRESH)
    now = utc_now()
    if current.revoked_at is not None:
        _revoke_family(session, current.family_id)
        record(session, "auth.refresh_reuse_detected", current.principal_id, ip)
        raise AppError(*INVALID_REFRESH)
    if current.expires_at <= now:
        raise AppError(*INVALID_REFRESH)
    user = get_by_id(session, current.principal_id)
    if user is None or user.status != "active" or user.email_verified_at is None:
        _revoke_family(session, current.family_id)
        raise AppError(*INVALID_REFRESH)
    current.revoked_at = now
    access, expires, new_token = issue_session(session, user, ip, user_agent, current.family_id)
    return user, access, expires, new_token


def logout(session: Session, token: str | None, ip: str) -> None:
    """Ends this device's session. Idempotent: an unknown or already-ended session is fine."""
    current = _find_refresh(session, token)
    if current is None:
        return
    _revoke_family(session, current.family_id)
    record(session, "auth.logged_out", current.principal_id, ip)


# --- Account security: step-up, password change, other devices (FR-25) -------------------------

INVALID_PASSWORD = ("INVALID_PASSWORD", "That password isn't right.", 401)


def check_password(session: Session, user: User, password: str, ip: str, purpose: str) -> None:
    """Raises 401 INVALID_PASSWORD (and audits it) unless `password` is the user's."""
    if not verify_password(password, user.password_hash):
        record(session, "auth.password_check_failed", user.id, ip, {"purpose": purpose})
        raise AppError(*INVALID_PASSWORD)


def sign_out_other_devices(session: Session, user: User, keep_family: UUID | None) -> None:
    """
    Ends every other session: all access tokens stop working (token_version), and every refresh
    family except this device's is revoked, so only this device can get a fresh access token.
    """
    user.token_version += 1
    statement = update(RefreshSession).where(
        RefreshSession.principal_type == "user",
        RefreshSession.principal_id == user.id,
        RefreshSession.revoked_at.is_(None),
    )
    if keep_family is not None:
        statement = statement.where(RefreshSession.family_id != keep_family)
    session.execute(statement.values(revoked_at=utc_now()))


def change_password(
    session: Session,
    user: User,
    current_password: str,
    new_password: str,
    ip: str,
    keep_family: UUID | None,
) -> None:
    check_password(session, user, current_password, ip, "password_change")
    fields: dict[str, str] = {}
    if new_password == current_password:
        fields["new_password"] = "Choose a password that's different from your current one."
    elif new_password.lower() == user.email.lower():
        fields["new_password"] = "Password must not equal the email."
    if fields:
        raise AppError("VALIDATION_ERROR", "Check the highlighted fields.", 422, fields=fields)
    user.password_hash = hash_password(new_password)
    sign_out_other_devices(session, user, keep_family)
    record(session, "auth.password_changed", user.id, ip)
    queue_security_alert(session, user, "password_changed")


#: The bell's sentence for each security change.
SECURITY_CHANGES = {
    "password_changed": "Your password was changed.",
    "password_reset": "Your password was reset.",
    "email_change_requested": "Someone asked to change your sign-in email.",
    "email_changed": "Your sign-in email was changed.",
    "phone_changed": "Your phone number was changed.",
}


def queue_security_alert(session: Session, user: User, change: str) -> None:
    """Tells the account's email address about a security change (mandatory notification)."""
    event_key = f"security_alert:{change}:{user.id}:{uuid4()}"
    notify(
        session,
        user,
        "security_alert",
        event_key,
        {
            "heading": SECURITY_CHANGES.get(change, "Your account's security settings changed.")
            + " If this wasn't you, contact support now.",
            "change": change.replace("_", " ").capitalize(),
        },
    )
    inbox.post(
        session,
        user,
        "security_alert",
        event_key,
        {
            "title": "Security alert",
            "heading": SECURITY_CHANGES.get(change, "Your account's security settings changed.")
            + " If this wasn't you, contact support now.",
            "link": "/settings/security",
        },
    )


# --- Forgot password ---------------------------------------------------------------------------

RESET_LINK_INVALID = ("RESET_LINK_INVALID", "This reset link isn't valid or has expired.", 400)


def _reset_hash(raw: str) -> str:
    secret = get_settings().token_hmac_secret.encode()
    return hmac.new(secret, f"user:reset_password:{raw}".encode(), hashlib.sha256).hexdigest()


def reset_link(raw: str) -> str:
    # The token goes in the fragment, which browsers never send to a server or in a Referer.
    return f"{get_settings().app_base_url.rstrip('/')}/reset-password#token={raw}"


def forgot_password(session: Session, email: str, ip: str) -> tuple[User, str, AuthToken] | None:
    """
    Issues a single-use reset link for an active, verified account. The caller always answers
    the same way, so the reply never says whether the email has an account. Earlier unused
    links stop working.
    """
    user = get_by_email(session, email.lower())
    if user is None or user.status != "active" or user.email_verified_at is None:
        record(
            session, "auth.password_reset_requested", user.id if user else None, ip, {"sent": False}
        )
        return None
    session.execute(
        update(AuthToken)
        .where(
            AuthToken.user_id == user.id,
            AuthToken.purpose == "reset_password",
            AuthToken.used_at.is_(None),
            AuthToken.invalidated_at.is_(None),
        )
        .values(invalidated_at=utc_now())
    )
    raw = secrets.token_urlsafe(32)
    token = AuthToken(
        user_id=user.id,
        purpose="reset_password",
        token_hash=_reset_hash(raw),
        expires_at=utc_now() + timedelta(minutes=get_settings().password_reset_ttl_minutes),
    )
    session.add(token)
    session.flush()
    record(session, "auth.password_reset_requested", user.id, ip, {"sent": True})
    return user, raw, token


def _reset_token(session: Session, raw: str) -> tuple[AuthToken, User]:
    token = session.scalar(
        select(AuthToken).where(
            AuthToken.token_hash == _reset_hash(raw), AuthToken.purpose == "reset_password"
        )
    )
    if (
        token is None
        or token.used_at is not None
        or token.invalidated_at is not None
        or token.expires_at <= utc_now()
    ):
        raise AppError(*RESET_LINK_INVALID)
    user = get_by_id(session, token.user_id)
    if user is None or user.status != "active":
        raise AppError(*RESET_LINK_INVALID)
    return token, user


def check_reset(session: Session, raw: str) -> str:
    """The masked email the link is for; raises RESET_LINK_INVALID otherwise."""
    _, user = _reset_token(session, raw)
    local, _, domain = user.email.partition("@")
    return f"{local[:1]}***@{domain}"


def reset_password(session: Session, raw: str, new_password: str, ip: str) -> None:
    """Sets the new password, uses up the link and signs every device out."""
    token, user = _reset_token(session, raw)
    if new_password.lower() == user.email.lower():
        raise AppError(
            "VALIDATION_ERROR",
            "Check the highlighted fields.",
            422,
            fields={"new_password": "Password must not equal the email."},
        )
    token.used_at = utc_now()
    user.password_hash = hash_password(new_password)
    sign_out_other_devices(session, user, None)
    record(session, "auth.password_reset", user.id, ip)
    queue_security_alert(session, user, "password_reset")
