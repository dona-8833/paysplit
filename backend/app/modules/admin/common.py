"""Shared pieces of the admin console (FR-29 to FR-33): roles, guards, secrets and audit.

Secrets an admin handles (passwords, step-up, reset and invite tokens) are stored only as hashes
and never logged.
"""

import hashlib
import hmac
import secrets
from datetime import UTC, datetime
from ipaddress import ip_address, ip_network
from typing import Literal
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import DEVELOPMENT_ENVIRONMENTS, MIN_SECRET_LENGTH, get_settings
from app.core.exceptions import AppError
from app.modules.admin.models import Admin
from app.modules.audit.models import AuditLog

Permission = Literal[
    "overview_read",
    "users_read",
    "users_kyc_recheck",
    "salary_payments_read",
    "destinations_read",
    "rules_read",
    "executions_read",
    "payins_read",
    "payins_create",
    "payins_manage",
    "self_manage",
    "demo_manage",
]

READ_PERMISSIONS: tuple[Permission, ...] = (
    "overview_read",
    "users_read",
    "salary_payments_read",
    "destinations_read",
    "rules_read",
    "executions_read",
    "payins_read",
    "self_manage",
    # Re-asks the provider and applies its own decision: safe for support too.
    "users_kyc_recheck",
)
ROLE_PERMISSIONS: dict[str, tuple[Permission, ...]] = {
    "admin": (*READ_PERMISSIONS, "payins_create", "payins_manage", "demo_manage"),
    "support": READ_PERMISSIONS,
}
ROLE_LABELS = {"admin": "Administrator", "support": "Support"}
DEFAULT_ADMIN_SECRET = "development-admin-jwt-secret-change-me"


def utc_now() -> datetime:
    return datetime.now(UTC)


def aware(value: datetime) -> datetime:
    """SQLite hands back naive datetimes; Postgres aware ones. Compare them as UTC either way."""
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def permissions_for(admin: Admin) -> list[Permission]:
    return list(ROLE_PERMISSIONS.get(admin.role, ()))


def has_permission(admin: Admin, permission: Permission) -> bool:
    return permission in ROLE_PERMISSIONS.get(admin.role, ())


def forbidden() -> AppError:
    return AppError("FORBIDDEN", "Your role can't do this.", 403)


def require_configured() -> None:
    """Outside development the console stays shut until it has its own signing secret."""
    settings = get_settings()
    if settings.environment.lower() in DEVELOPMENT_ENVIRONMENTS:
        return
    secret = settings.admin_jwt_secret
    if secret == DEFAULT_ADMIN_SECRET or len(secret) < MIN_SECRET_LENGTH:
        raise AppError("ADMIN_NOT_CONFIGURED", "The admin console isn't set up yet.", 503)


def require_allowed_ip(ip: str) -> None:
    """ADMIN_IP_ALLOWLIST: comma-separated addresses or CIDR ranges. Empty allows any network."""
    allowlist = [part.strip() for part in get_settings().admin_ip_allowlist.split(",")]
    allowlist = [part for part in allowlist if part]
    if not allowlist:
        return
    try:
        address = ip_address(ip)
        if any(address in ip_network(entry, strict=False) for entry in allowlist):
            return
    except ValueError:
        pass
    raise AppError("ADMIN_IP_NOT_ALLOWED", "Admin access isn't allowed from this network.", 403)


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(purpose: str, token: str) -> str:
    secret = get_settings().token_hmac_secret.encode()
    return hmac.new(secret, f"admin:{purpose}:{token}".encode(), hashlib.sha256).hexdigest()


def record(
    session: Session,
    action: str,
    admin_id: UUID | None,
    ip: str | None,
    *,
    target_type: str = "admin",
    target_id: UUID | None = None,
    metadata: dict[str, object] | None = None,
) -> None:
    """An audit row for an admin action. Metadata must never hold secrets or account numbers."""
    session.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin_id,
            action=action,
            target_type=target_type,
            target_id=target_id if target_id is not None else admin_id,
            ip=ip,
            metadata_json=metadata or {},
        )
    )


def mask_email(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:1]}{'*' * max(1, min(len(name) - 1, 6))}@{domain}"


def mask_phone(phone: str | None) -> str | None:
    if not phone:
        return None
    return f"{phone[:4]}{'*' * max(0, len(phone) - 7)}{phone[-3:]}"


def decode_family(authorization: str | None) -> UUID | None:
    """The session id in an admin bearer token, if the token is still valid."""
    from app.core.security import decode_admin_access_token

    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    claims = decode_admin_access_token(authorization.split(" ", 1)[1].strip())
    try:
        return UUID(str(claims["sid"])) if claims and claims.get("sid") else None
    except ValueError:
        return None
