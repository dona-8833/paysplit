"""Admin request bodies. Responses are built as plain dicts in the routers."""

from pydantic import BaseModel, EmailStr, Field


class SignInRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class EmailRequest(BaseModel):
    email: EmailStr


class TokenRequest(BaseModel):
    token: str = Field(min_length=1, max_length=256)


class NewPassword(BaseModel):
    new_password: str = Field(min_length=1, max_length=256)
    confirm_password: str = Field(min_length=1, max_length=256)


class ResetPasswordRequest(TokenRequest, NewPassword):
    pass


class AcceptInviteRequest(TokenRequest, NewPassword):
    pass


class StepUpRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class ProfileUpdate(BaseModel):
    first_name: str | None = Field(default=None, min_length=1, max_length=50)
    last_name: str | None = Field(default=None, min_length=1, max_length=50)
    phone: str | None = Field(default=None, max_length=20)


class PasswordChangeRequest(NewPassword):
    current_password: str = Field(min_length=1, max_length=256)


class PayinCreate(BaseModel):
    user_id: str
    amount_minor: int
    note: str | None = Field(default=None, max_length=200)
