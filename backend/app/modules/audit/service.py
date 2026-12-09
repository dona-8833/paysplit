from uuid import UUID

from sqlalchemy.orm import Session

from app.modules.audit.models import AuditLog


def record(
    session: Session,
    action: str,
    target_id: UUID | None = None,
    ip: str | None = None,
    metadata: dict[str, object] | None = None,
) -> None:
    session.add(
        AuditLog(
            actor_type="user",
            action=action,
            target_type="user",
            target_id=target_id,
            ip=ip,
            metadata_json=metadata or {},
        )
    )
