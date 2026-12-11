"""Audit log request and response schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class SecurityActivityItem(BaseModel):
    id: str
    action: str
    label: str
    category: str
    outcome: Literal["success", "denied", "failed"]
    at: datetime
    ip_masked: str | None
    # Devices aren't recorded yet; the field is here so the shape doesn't change when they are.
    device: str | None


class SecurityActivityPage(BaseModel):
    items: list[SecurityActivityItem]
    next_cursor: str | None
