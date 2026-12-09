import os
from pathlib import Path

import pytest
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import dispose_engine, initialize_engine


def test_database_url_is_required(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.chdir(tmp_path)

    with pytest.raises(RuntimeError, match="DATABASE_URL is required"):
        get_settings()


def test_database_connection() -> None:
    env_file = Path(__file__).resolve().parents[1] / ".env"
    if not os.environ.get("DATABASE_URL") and not env_file.is_file():
        pytest.skip("Set DATABASE_URL or provide backend/.env to run the Neon integration test.")

    engine = initialize_engine()
    try:
        with engine.connect() as connection:
            assert connection.scalar(text("SELECT 1")) == 1
    finally:
        dispose_engine()
