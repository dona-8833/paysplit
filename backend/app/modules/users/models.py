from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    text,
)
from sqlalchemy.dialects.postgresql import CITEXT
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("status IN ('active','suspended','closed')", name="ck_users_status"),
    )
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(CITEXT(), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String, nullable=False)
    first_name: Mapped[str] = mapped_column(String(50), nullable=False)
    last_name: Mapped[str] = mapped_column(String(50), nullable=False)
    country_code: Mapped[str | None] = mapped_column(String(2))
    phone_e164: Mapped[str | None] = mapped_column(String(20))
    expected_salary_day: Mapped[int | None] = mapped_column(Integer)
    # Setup checklist income details: what the customer told us, never checked against payments.
    employer_name: Mapped[str | None] = mapped_column(String(100))
    monthly_salary_minor: Mapped[int | None] = mapped_column(BigInteger)
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String, server_default="active", nullable=False)
    kyc_status: Mapped[str] = mapped_column(String, server_default="not_started", nullable=False)
    token_version: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=text("now()"),
        onupdate=text("now()"),
        nullable=False,
    )


class AccountClosureRequest(Base):
    """A request to close the account. Pending while support pays out what's left (FR-25)."""

    __tablename__ = "account_closure_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','completed','cancelled')", name="ck_account_closure_status"
        ),
        Index(
            "uq_account_closure_pending",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
            sqlite_where=text("status = 'pending'"),
        ),
    )
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String, nullable=False)
    reason_code: Mapped[str] = mapped_column(String, nullable=False)
    reason_text: Mapped[str | None] = mapped_column(String)
    # "<user id>:<client key>": a retried request finds the one it already made.
    idempotency_key: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    # What was left in PaySplit when it was requested, for support.
    balance_minor: Mapped[int] = mapped_column(BigInteger, server_default="0", nullable=False)
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
