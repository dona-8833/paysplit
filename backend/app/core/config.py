from pathlib import Path

from pydantic import Field, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "PaySplit API"
    environment: str = "development"
    database_url: str = Field(min_length=1, validation_alias="DATABASE_URL")
    # Browser origins allowed to call the API with credentials. Comma-separated for several,
    # e.g. "http://localhost:5173,https://app.paysplit.example".
    frontend_origin: str = "http://localhost:5173,http://127.0.0.1:5173"
    jwt_secret: str = Field(
        default="development-jwt-secret-change-me", min_length=1, validation_alias="JWT_SECRET"
    )
    token_hmac_secret: str = Field(
        default="development-token-hmac-secret-change-me",
        min_length=1,
        validation_alias="TOKEN_HMAC_SECRET",
    )
    email_code_ttl_minutes: int = 15
    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 30
    cookie_secure: bool = False
    # Brevo transactional email API key (starts with "xkeysib-"). Empty: emails are skipped.
    brevo_api_key: str = ""
    # Must be a sender (or domain) verified in your Brevo account.
    email_from: str = "PaySplit <noreply@example.com>"

    @property
    def cors_origins(self) -> list[str]:
        """FRONTEND_ORIGIN split into exact origins (no trailing slash, no wildcards)."""
        return [
            origin.strip().rstrip("/")
            for origin in self.frontend_origin.split(",")
            if origin.strip()
        ]

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


def get_settings() -> Settings:
    try:
        return Settings()
    except ValidationError as error:
        if any(issue["loc"] == ("DATABASE_URL",) for issue in error.errors()):
            raise RuntimeError(
                f"DATABASE_URL is required. Set it in {BACKEND_DIR / '.env'} "
                "or the process environment."
            ) from error
        raise
