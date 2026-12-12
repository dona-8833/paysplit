"""User-visible transaction records."""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Index, String, Text, text
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint(
            "type IN ("
            "'salary_credit','wallet_allocation','beneficiary_transfer',"
            "'wallet_to_salary','transfer_reversal','fee','refund')",
            name="ck_transactions_type",
        ),
        CheckConstraint("direction IN ('in','out','internal')", name="ck_transactions_direction"),
        Index("ix_transactions_user_created", "user_id", "created_at", "id"),
        Index("ix_transactions_user_type_status", "user_id", "type", "status", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    reference: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    type: Mapped[str] = mapped_column(String, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False)
    direction: Mapped[str] = mapped_column(String, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    source_label: Mapped[str | None] = mapped_column(Text)
    destination_label: Mapped[str | None] = mapped_column(Text)
    destination_category: Mapped[str | None] = mapped_column(String)
    source_type: Mapped[str | None] = mapped_column(String)
    source_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    destination_type: Mapped[str | None] = mapped_column(String)
    destination_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    fee_minor: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default="0")
    currency: Mapped[str] = mapped_column(String(3), nullable=False, server_default="NGN")
    salary_payment_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    provider_reference: Mapped[str | None] = mapped_column(String)
    failure_reason: Mapped[str | None] = mapped_column(Text)
    is_test: Mapped[bool] = mapped_column(nullable=False, server_default="false")
    split_execution_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    split_allocation_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    split_rule_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    related_transaction_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
