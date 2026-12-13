from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SalaryAccount(Base):
    __tablename__ = "salary_accounts"
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    provider: Mapped[str] = mapped_column(String, nullable=False)
    is_test: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    provider_bank_slug: Mapped[str | None] = mapped_column(String)
    provider_customer_ref: Mapped[str | None] = mapped_column(String)
    provider_account_ref: Mapped[str | None] = mapped_column(String)
    account_number: Mapped[str | None] = mapped_column(String)
    account_name: Mapped[str | None] = mapped_column(String)
    bank_name: Mapped[str | None] = mapped_column(String)
    bank_code: Mapped[str | None] = mapped_column(String)
    status: Mapped[str] = mapped_column(String, nullable=False, server_default="pending")
    failure_code: Mapped[str | None] = mapped_column(String)
    failure_message: Mapped[str | None] = mapped_column(Text)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    ledger_account_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True), unique=True)
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    provisioned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=text("now()"),
        onupdate=text("now()"),
        nullable=False,
    )


class SalaryPayment(Base):
    __tablename__ = "salary_payments"
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    salary_account_id: Mapped[UUID] = mapped_column(
        ForeignKey("salary_accounts.id", ondelete="CASCADE"), nullable=False
    )
    provider: Mapped[str] = mapped_column(String, nullable=False)
    provider_reference: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), server_default="NGN", nullable=False)
    sender_name: Mapped[str | None] = mapped_column(String)
    sender_account_masked: Mapped[str | None] = mapped_column(String)
    narration: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String, nullable=False)
    split_status: Mapped[str] = mapped_column(String, nullable=False, server_default="unsplit")
    # The split that used this payment ("split" status); null while unsplit.
    split_execution_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    is_test: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    # customer: a real credit to the account. admin_test_payin: a test pay-in an admin started.
    origin: Mapped[str] = mapped_column(String, nullable=False, server_default="customer")
    payin_run_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    # Why the automatic split didn't run for this payment (e.g. CYCLE_ALREADY_SPLIT), or null.
    auto_split_skipped_reason: Mapped[str | None] = mapped_column(String)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ledger_journal_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    transaction_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )


class UnmatchedCredit(Base):
    __tablename__ = "unmatched_credits"
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    provider: Mapped[str] = mapped_column(String, nullable=False)
    provider_reference: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    receiver_account_number: Mapped[str] = mapped_column(String, nullable=False)
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    payload_redacted: Mapped[dict[str, object]] = mapped_column(JSONB, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False, server_default="open")
    ledger_journal_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
