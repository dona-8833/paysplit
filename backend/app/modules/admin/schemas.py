"""Admin request bodies. Responses are built as plain dicts in the routers."""

from pydantic import BaseModel, EmailStr, Field, model_validator


class SignInRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class MfaTokenRequest(BaseModel):
    mfa_token: str = Field(min_length=1, max_length=256)


class EnrolConfirmRequest(MfaTokenRequest):
    code: str = Field(min_length=1, max_length=16)


class VerifyRequest(MfaTokenRequest):
    code: str | None = Field(default=None, max_length=16)
    recovery_code: str | None = Field(default=None, max_length=32)

    @model_validator(mode="after")
    def one_secret(self) -> "VerifyRequest":
        if not self.code and not self.recovery_code:
            raise ValueError("Enter a code or a recovery code.")
        return self


class EmailRequest(BaseModel):
    email: EmailStr


class TokenRequest(BaseModel):
    token: str = Field(min_length=1, max_length=256)


class NewPassword(BaseModel):
    new_password: str = Field(min_length=1, max_length=256)
    confirm_password: str = Field(min_length=1, max_length=256)


class ResetPasswordRequest(TokenRequest, NewPassword):
    code: str | None = Field(default=None, max_length=16)
    recovery_code: str | None = Field(default=None, max_length=32)


class AcceptInviteRequest(TokenRequest, NewPassword):
    pass


class StepUpRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)
    code: str = Field(min_length=1, max_length=16)


class ProfileUpdate(BaseModel):
    first_name: str | None = Field(default=None, min_length=1, max_length=50)
    last_name: str | None = Field(default=None, min_length=1, max_length=50)
    phone: str | None = Field(default=None, max_length=20)


class PasswordChangeRequest(NewPassword):
    current_password: str = Field(min_length=1, max_length=256)
    code: str = Field(min_length=1, max_length=16)


class PayinCreate(BaseModel):
    user_id: str
    amount_minor: int
    note: str | None = Field(default=None, max_length=200)
