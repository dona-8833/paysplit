"""Split executions (FR-18 to FR-20): one run of the rules over salary, and what each rule did."""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SplitExecution(Base):
    __tablename__ = "split_executions"
    __table_args__ = (
        Index("ix_split_executions_user_time", "user_id", "executed_at"),
        # One automatic split per customer per pay cycle, enforced by the database (rule 9.2).
        Index(
            "uq_split_executions_auto_cycle",
            "user_id",
            "pay_cycle",
            unique=True,
            postgresql_where=text("trigger = 'automatic'"),
            sqlite_where=text("trigger = 'automatic'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    reference: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    trigger: Mapped[str] = mapped_column(String, nullable=False)
    # "<user id>:<Idempotency-Key>" for Run Now; null for automatic splits.
    idempotency_key: Mapped[str | None] = mapped_column(String, unique=True)
    status: Mapped[str] = mapped_column(String, nullable=False)
    pay_cycle: Mapped[str | None] = mapped_column(String)
    salary_amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    available_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    allocated_wallets_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    transferred_beneficiaries_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    pending_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    remaining_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=text("now()"),
        onupdate=text("now()"),
        nullable=False,
    )


class SplitAllocation(Base):
    """One rule's part of an execution. Names are copied so history survives renames and deletes."""

    __tablename__ = "split_allocations"
    __table_args__ = (Index("ix_split_allocations_rule", "rule_id"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    execution_id: Mapped[UUID] = mapped_column(
        ForeignKey("split_executions.id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    priority: Mapped[int] = mapped_column(Integer, nullable=False)
    rule_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("split_rules.id", ondelete="SET NULL")
    )
    rule_name: Mapped[str] = mapped_column(String, nullable=False)
    destination_type: Mapped[str] = mapped_column(String, nullable=False)
    destination_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), nullable=False)
    destination_name: Mapped[str] = mapped_column(String, nullable=False)
    destination_category: Mapped[str] = mapped_column(String, nullable=False)
    destination_masked: Mapped[str | None] = mapped_column(String)
    method: Mapped[str] = mapped_column(String, nullable=False)
    value: Mapped[int] = mapped_column(BigInteger, nullable=False)
    requested_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    actual_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    available_before_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False)
    reason_code: Mapped[str | None] = mapped_column(String)
    reason_message: Mapped[str | None] = mapped_column(Text)
    ledger_journal_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    transaction_status: Mapped[str | None] = mapped_column(String)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=text("now()"),
        onupdate=text("now()"),
        nullable=False,
    )
