from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LedgerAccount(Base):
    __tablename__ = "ledger_accounts"
    __table_args__ = (
        # A customer's salary or wallet balance never goes below zero; provider clearing
        # ("external") accounts mirror outside money and may (migration 0022).
        CheckConstraint(
            "kind = 'external' OR balance_minor >= 0", name="ck_ledger_accounts_non_negative"
        ),
    )
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    code: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    kind: Mapped[str] = mapped_column(String, nullable=False)
    normal_side: Mapped[str] = mapped_column(String, nullable=False)
    owner_user_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    wallet_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    currency: Mapped[str] = mapped_column(String(3), server_default="NGN", nullable=False)
    balance_minor: Mapped[int] = mapped_column(BigInteger, server_default="0", nullable=False)
    version: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )


class LedgerJournal(Base):
    __tablename__ = "ledger_journals"
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    kind: Mapped[str] = mapped_column(String, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    transaction_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL")
    )
    posted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )


class LedgerEntry(Base):
    __tablename__ = "ledger_entries"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    journal_id: Mapped[UUID] = mapped_column(ForeignKey("ledger_journals.id"), nullable=False)
    account_id: Mapped[UUID] = mapped_column(ForeignKey("ledger_accounts.id"), nullable=False)
    side: Mapped[str] = mapped_column(String(1), nullable=False)
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
