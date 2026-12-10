from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, String, text
from sqlalchemy.dialects.postgresql import BYTEA
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Beneficiary(Base):
    __tablename__ = "beneficiaries"
    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    category: Mapped[str] = mapped_column(String, nullable=False)
    bank_code: Mapped[str] = mapped_column(String, nullable=False)
    bank_name: Mapped[str] = mapped_column(String, nullable=False)
    account_number_enc: Mapped[bytes] = mapped_column(BYTEA, nullable=False)
    account_number_hmac: Mapped[str] = mapped_column(String, nullable=False)
    account_last4: Mapped[str] = mapped_column(String(4), nullable=False)
    account_name: Mapped[str | None] = mapped_column(String)
    name_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    narration: Mapped[str | None] = mapped_column(String(50))
    provider_recipient_ref: Mapped[str | None] = mapped_column(String)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=text("now()"),
        onupdate=text("now()"),
        nullable=False,
    )
