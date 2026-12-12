from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import BYTEA, CITEXT
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Admin(Base):
    __tablename__ = "admins"
    __table_args__ = (
        CheckConstraint("role IN ('admin','support')", name="ck_admins_role"),
        CheckConstraint("status IN ('invited','active','disabled')", name="ck_admins_status"),
    )
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(CITEXT(), unique=True, nullable=False)
    password_hash: Mapped[str | None] = mapped_column(Text)
    first_name: Mapped[str] = mapped_column(String(50), nullable=False)
    last_name: Mapped[str] = mapped_column(String(50), nullable=False)
    phone_e164: Mapped[str | None] = mapped_column(String(20))
    role: Mapped[str] = mapped_column(String, nullable=False, server_default="support")
    status: Mapped[str] = mapped_column(String, nullable=False, server_default="invited")
    token_version: Mapped[int] = mapped_column(default=0, nullable=False)
    failed_sign_in_count: Mapped[int] = mapped_column(SmallInteger, default=0, nullable=False)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    totp_secret_ciphertext: Mapped[bytes | None] = mapped_column(BYTEA)
    totp_enabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The last time step whose code was accepted, so a code can't be replayed.
    totp_last_step: Mapped[int | None] = mapped_column(BigInteger)
    last_sign_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )


class AdminToken(Base):
    """A single-use secret for an admin: MFA step, password reset, invite or step-up. Hash only."""

    __tablename__ = "admin_tokens"
    __table_args__ = (
        CheckConstraint(
            "purpose IN ('mfa_verify','mfa_enrol','reset_password','invite','step_up')",
            name="ck_admin_tokens_purpose",
        ),
    )
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    admin_id: Mapped[UUID] = mapped_column(
        ForeignKey("admins.id", ondelete="CASCADE"), nullable=False
    )
    purpose: Mapped[str] = mapped_column(String, nullable=False)
    token_hash: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    # mfa_enrol only: the authenticator secret being set up, encrypted, until it is confirmed.
    secret_ciphertext: Mapped[bytes | None] = mapped_column(BYTEA)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    failed_attempts: Mapped[int] = mapped_column(SmallInteger, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )


class AdminRecoveryCode(Base):
    __tablename__ = "admin_recovery_codes"
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    admin_id: Mapped[UUID] = mapped_column(
        ForeignKey("admins.id", ondelete="CASCADE"), nullable=False
    )
    code_hash: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )


class PayinRun(Base):
    """A test salary pay-in an admin started for a user (FR-32)."""

    __tablename__ = "payin_runs"
    __table_args__ = (
        CheckConstraint("amount_submitted_minor > 0", name="ck_payin_runs_amount"),
        CheckConstraint(
            "status IN ('awaiting_payment','payment_received','confirmed','cancelled','expired',"
            "'failed')",
            name="ck_payin_runs_status",
        ),
    )
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    reference: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    admin_id: Mapped[UUID] = mapped_column(ForeignKey("admins.id"), nullable=False)
    method: Mapped[str] = mapped_column(String, nullable=False)
    amount_submitted_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    note: Mapped[str | None] = mapped_column(String(200))
    narration: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False)
    # "<admin id>:<Idempotency-Key>", and a hash of the request it was first used with.
    idempotency_key: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    request_hash: Mapped[str] = mapped_column(String, nullable=False)
    salary_payment_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    provider_reference: Mapped[str | None] = mapped_column(String)
    failure_reason: Mapped[str | None] = mapped_column(Text)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
