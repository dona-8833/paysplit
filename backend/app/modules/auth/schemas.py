from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.modules.users.schemas import UserOut


class RegisterRequest(BaseModel):
    first_name: str = Field(min_length=1, max_length=50)
    last_name: str = Field(min_length=1, max_length=50)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    confirm_password: str

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("first_name", "last_name", mode="before")
    @classmethod
    def trim_name(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("password", "confirm_password", mode="before")
    @classmethod
    def trim_password(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_password(self) -> "RegisterRequest":
        fields: dict[str, str] = {}
        if not any(char.isalpha() for char in self.password):
            fields["password"] = "Password must contain at least one letter."
        elif not any(char.isdigit() for char in self.password):
            fields["password"] = "Password must contain at least one number."
        if self.password.lower() == str(self.email).lower():
            fields["password"] = "Password must not equal the email."
        if self.confirm_password != self.password:
            fields["confirm_password"] = "Passwords do not match."
        if fields:
            from pydantic_core import PydanticCustomError

            raise PydanticCustomError(
                "auth_validation", "Invalid registration fields", {"fields": fields}
            )
        return self


class EmailCodeRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class LoginRequest(BaseModel):
    email: EmailStr
    # No strength rules here: those apply when a password is set, not when it's checked.
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("password", mode="before")
    @classmethod
    def trim_password(cls, value: object) -> object:
        # Registration trims passwords before hashing, so login must compare the same way.
        return value.strip() if isinstance(value, str) else value


class EmailRequest(BaseModel):
    email: EmailStr


class RegisterResponse(BaseModel):
    email: EmailStr
    verification: str


class VerifyResponse(BaseModel):
    access_token: str
    token_type: str
    expires_in: int
    user: UserOut


# Login and refresh answer exactly like verify-email: a fresh access token plus the user.
SessionResponse = VerifyResponse


class StepUpRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)

    @field_validator("password", mode="before")
    @classmethod
    def trim_password(cls, value: object) -> object:
        # Passwords are trimmed when set, so they're compared the same way.
        return value.strip() if isinstance(value, str) else value


class StepUpResponse(BaseModel):
    step_up_token: str
    expires_in: int


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)
    confirm_password: str

    @field_validator("current_password", "new_password", "confirm_password", mode="before")
    @classmethod
    def trim_password(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_password(self) -> "PasswordChangeRequest":
        fields: dict[str, str] = {}
        if not any(char.isalpha() for char in self.new_password):
            fields["new_password"] = "Password must contain at least one letter."
        elif not any(char.isdigit() for char in self.new_password):
            fields["new_password"] = "Password must contain at least one number."
        if self.confirm_password != self.new_password:
            fields["confirm_password"] = "Passwords do not match."
        if fields:
            from pydantic_core import PydanticCustomError

            raise PydanticCustomError(
                "auth_validation", "Invalid password fields", {"fields": fields}
            )
        return self


class ResetTokenRequest(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class ResetCheckResponse(BaseModel):
    valid: bool
    email_masked: str


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    new_password: str = Field(min_length=10, max_length=128)
    confirm_password: str

    @field_validator("new_password", "confirm_password", mode="before")
    @classmethod
    def trim_password(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_password(self) -> "ResetPasswordRequest":
        # The same rules as registration and password change.
        fields: dict[str, str] = {}
        if not any(char.isalpha() for char in self.new_password):
            fields["new_password"] = "Password must contain at least one letter."
        elif not any(char.isdigit() for char in self.new_password):
            fields["new_password"] = "Password must contain at least one number."
        if self.confirm_password != self.new_password:
            fields["confirm_password"] = "Passwords do not match."
        if fields:
            from pydantic_core import PydanticCustomError

            raise PydanticCustomError(
                "auth_validation", "Invalid password fields", {"fields": fields}
            )
        return self
