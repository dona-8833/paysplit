"""An admin's own security and console activity (FR-33), from the audit log.

IPs are masked and metadata is never passed through.
"""

from datetime import datetime, timedelta
from typing import cast

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.modules.admin.common import aware, utc_now
from app.modules.admin.models import Admin
from app.modules.audit.activity import decode_cursor, encode_cursor, mask_ip
from app.modules.audit.models import AuditLog

WINDOW = timedelta(days=90)

LABELS: dict[str, tuple[str, str]] = {
    "admin.signed_in": ("Signed in", "success"),
    "admin.signed_out": ("Signed out", "success"),
    "admin.password_accepted": ("Password accepted, waiting for code", "success"),
    "admin.sign_in_failed": ("Sign-in with a wrong password", "failed"),
    "admin.sign_in_locked": ("Sign-in blocked while locked", "denied"),
    "admin.locked": ("Locked after too many attempts", "denied"),
    "admin.mfa_failed": ("Wrong authenticator code", "failed"),
    "admin.mfa_enrolled": ("Two-step verification turned on", "success"),
    "admin.recovery_code_used": ("Signed in with a recovery code", "success"),
    "admin.recovery_codes_created": ("New recovery codes created", "success"),
    "admin.session_expired": ("Session ended after inactivity or time limit", "success"),
    "admin.refresh_reuse_detected": ("An old session was reused, so it was ended", "denied"),
    "admin.step_up": ("Password and code confirmed for a sensitive change", "success"),
    "admin.step_up_failed": ("Sensitive change not confirmed", "failed"),
    "admin.password_changed": ("Password changed", "success"),
    "admin.password_change_failed": ("Password change with a wrong password", "failed"),
    "admin.password_reset": ("Password reset by email link", "success"),
    "admin.reset_requested": ("Password reset requested", "success"),
    "admin.reset_code_failed": ("Password reset with a wrong code", "failed"),
    "admin.invite_accepted": ("Invite accepted", "success"),
    "admin.profile_updated": ("Profile details changed", "success"),
    "admin.payin_started": ("Started a test salary pay-in", "success"),
    "admin.payin_cancelled": ("Cancelled a test salary pay-in", "success"),
    "admin.payin_checked": ("Checked a pay-in with the provider", "success"),
    "admin.payin_split": ("Split a test salary pay-in", "success"),
}


def page(session: Session, admin: Admin, cursor: str | None, limit: int) -> dict[str, object]:
    since: datetime = utc_now() - WINDOW
    query = select(AuditLog).where(
        AuditLog.actor_type == "admin",
        AuditLog.action.in_(list(LABELS)),
        or_(
            and_(AuditLog.target_type == "admin", AuditLog.target_id == admin.id),
            AuditLog.actor_id == admin.id,
        ),
        AuditLog.created_at >= since,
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
        label, outcome = LABELS[row.action]
        items.append(
            {
                "id": str(row.id),
                "action": row.action,
                "label": label,
                "outcome": outcome,
                "at": aware(cast(datetime, row.created_at)).isoformat(),
                "ip_masked": mask_ip(row.ip),
                "device": None,
            }
        )
    return {"items": items, "next_cursor": encode_cursor(rows[-1]) if more and rows else None}
