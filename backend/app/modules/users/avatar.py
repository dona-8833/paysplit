"""Profile photos: one small image per user, kept apart from `users` so sign-in never loads it.

The app shrinks a photo to 256 px and re-encodes it before uploading, which also drops its
metadata (such as where it was taken). The server still trusts nothing: it accepts only a JPEG,
PNG or WebP (recognised by its bytes, not the name it came with) of at most `MAX_BYTES`.
"""

import base64
import binascii
import re
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, LargeBinary, String
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.exceptions import AppError
from app.db.base import Base

MAX_BYTES = 300 * 1024
DATA_URL = re.compile(r"^data:image/[a-z+.-]+;base64,(?P<data>[A-Za-z0-9+/=\s]+)$")


class UserAvatar(Base):
    __tablename__ = "user_avatars"
    user_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    content_type: Mapped[str] = mapped_column(String(32), nullable=False)
    image: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


def image_type(data: bytes) -> str | None:
    """The image's real type from its first bytes; None for anything else."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def decode(value: str) -> tuple[bytes, str]:
    invalid = AppError(
        "VALIDATION_ERROR",
        "Choose a JPG, PNG or WebP photo.",
        422,
        fields={"image": "Choose a JPG, PNG or WebP photo."},
    )
    # Checked before decoding: base64 is a third larger than the image it carries.
    if len(value) > MAX_BYTES * 4 // 3 + 100:
        raise AppError(
            "VALIDATION_ERROR",
            "That photo is too large.",
            422,
            fields={"image": "Choose a smaller photo."},
        )
    match = DATA_URL.match(value)
    if match is None:
        raise invalid
    try:
        data = base64.b64decode(match["data"], validate=False)
    except (binascii.Error, ValueError):
        raise invalid from None
    content_type = image_type(data)
    if content_type is None or not data:
        raise invalid
    if len(data) > MAX_BYTES:
        raise AppError(
            "VALIDATION_ERROR",
            "That photo is too large.",
            422,
            fields={"image": "Choose a smaller photo."},
        )
    return data, content_type


def data_url(row: UserAvatar) -> str:
    return f"data:{row.content_type};base64,{base64.b64encode(row.image).decode()}"


def get(session: Session, user_id: UUID) -> UserAvatar | None:
    return session.get(UserAvatar, user_id)


def save(session: Session, user_id: UUID, value: str) -> UserAvatar:
    data, content_type = decode(value)
    row = session.get(UserAvatar, user_id)
    now = datetime.now(UTC)
    if row is None:
        row = UserAvatar(user_id=user_id, content_type=content_type, image=data, updated_at=now)
        session.add(row)
    else:
        row.content_type, row.image, row.updated_at = content_type, data, now
    return row


def remove(session: Session, user_id: UUID) -> bool:
    row = session.get(UserAvatar, user_id)
    if row is None:
        return False
    session.delete(row)
    return True
