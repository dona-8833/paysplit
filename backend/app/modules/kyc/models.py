from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class KycVerification(Base):
    __tablename__ = "kyc_verifications"
    __table_args__ = (
        UniqueConstraint("provider", "provider_session_id"),
        CheckConstraint(
            "identity_status IN ('not_started','in_progress','passed','failed','pending_review','not_required')",  # noqa: E501
            name="ck_kyc_identity_status",
        ),
        CheckConstraint(
            "liveness_status IN ('not_started','in_progress','passed','failed','pending_review','not_required')",  # noqa: E501
            name="ck_kyc_liveness_status",
        ),
        CheckConstraint(
            "overall_status IN ('not_started','in_progress','pending_review','action_required','approved','rejected','reverification_required','superseded')",  # noqa: E501
            name="ck_kyc_overall_status",
        ),
        CheckConstraint(
            "overall_status <> 'approved' OR (identity_status = 'passed' AND liveness_status IN ('passed','not_required'))",  # noqa: E501
            name="ck_kyc_approved_requirements",
        ),
        # Mirrors migrations 0004 so tests build the same rules as the database.
        Index(
            "uq_kyc_open_user",
            "user_id",
            unique=True,
            postgresql_where=text(
                "overall_status IN ('in_progress','pending_review','action_required')"
            ),
            sqlite_where=text(
                "overall_status IN ('in_progress','pending_review','action_required')"
            ),
        ),
        Index(
            "uq_kyc_approved_identity",
            "method",
            "id_hmac",
            unique=True,
            postgresql_where=text("overall_status = 'approved'"),
            sqlite_where=text("overall_status = 'approved'"),
        ),
    )
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    country_code: Mapped[str] = mapped_column(String(2), nullable=False)
    method: Mapped[str] = mapped_column(String, nullable=False)
    provider: Mapped[str] = mapped_column(String, nullable=False)
    provider_session_id: Mapped[str | None] = mapped_column(String)
    provider_session_url: Mapped[str | None] = mapped_column(Text)
    workflow_id: Mapped[str] = mapped_column(String, nullable=False)
    provider_status: Mapped[str | None] = mapped_column(String)
    identity_status: Mapped[str] = mapped_column(
        String, server_default="not_started", nullable=False
    )
    liveness_status: Mapped[str] = mapped_column(
        String, server_default="not_started", nullable=False
    )
    overall_status: Mapped[str] = mapped_column(
        String, server_default="not_started", nullable=False
    )
    id_last4: Mapped[str | None] = mapped_column(String(4))
    id_hmac: Mapped[str | None] = mapped_column(String)
    name_match: Mapped[str | None] = mapped_column(String)
    next_action_code: Mapped[str | None] = mapped_column(String)
    reason: Mapped[str | None] = mapped_column(Text)
    provider_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=text("now()"),
        onupdate=text("now()"),
        nullable=False,
    )


class KycEvent(Base):
    __tablename__ = "kyc_events"
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    verification_id: Mapped[UUID] = mapped_column(
        ForeignKey("kyc_verifications.id", ondelete="CASCADE"), nullable=False
    )
    from_overall: Mapped[str | None] = mapped_column(String)
    to_overall: Mapped[str | None] = mapped_column(String)
    from_identity: Mapped[str | None] = mapped_column(String)
    to_identity: Mapped[str | None] = mapped_column(String)
    from_liveness: Mapped[str | None] = mapped_column(String)
    to_liveness: Mapped[str | None] = mapped_column(String)
    provider_status: Mapped[str | None] = mapped_column(String)
    source: Mapped[str] = mapped_column(String, nullable=False)
    provider_event_id: Mapped[str | None] = mapped_column(String)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )


class WebhookEvent(Base):
    __tablename__ = "webhook_events"
    __table_args__ = (UniqueConstraint("provider", "external_id"),)
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    provider: Mapped[str] = mapped_column(String, nullable=False)
    external_id: Mapped[str] = mapped_column(String, nullable=False)
    event_type: Mapped[str] = mapped_column(String, nullable=False)
    signature_ok: Mapped[bool] = mapped_column(nullable=False)
    payload_redacted: Mapped[dict[str, object]] = mapped_column(JSONB, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    last_error: Mapped[str | None] = mapped_column(Text)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
