from pydantic import BaseModel, Field


class NotificationPreferenceUpdateItem(BaseModel):
    type: str
    channel: str
    enabled: bool


class NotificationPreferenceUpdate(BaseModel):
    updates: list[NotificationPreferenceUpdateItem] = Field(min_length=1, max_length=20)
