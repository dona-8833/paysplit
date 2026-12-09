from pathlib import Path

from pydantic import Field, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "PaySplit API"
    environment: str = "development"
    database_url: str = Field(min_length=1, validation_alias="DATABASE_URL")
    frontend_origin: str = "http://localhost:5173"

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
