from datetime import datetime

from pydantic import BaseModel, Field


class KycMethodOut(BaseModel):
    key: str
    label: str
    description: str
    #: Which choice card the method sits under: "nigeria" (BVN, NIN) or "international".
    region: str


class KycConfigOut(BaseModel):
    methods: list[KycMethodOut]
    liveness_required: bool


class KycStatusOut(BaseModel):
    overall_status: str
    identity_status: str
    liveness_status: str
    method: str | None
    id_masked: str | None
    next_action: dict[str, str | None] | None
    reason: str | None
    can_start_new: bool
    updated_at: datetime | None


class KycSessionRequest(BaseModel):
    method: str = Field(min_length=1)


class KycSessionOut(BaseModel):
    verification_id: str
    session_url: str
    expires_hint: str
