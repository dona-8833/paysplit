import os
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from alembic import command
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


def test_migrations_upgrade_downgrade_upgrade_on_clean_database(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    migration_url = os.environ.get("MIGRATION_TEST_DATABASE_URL")
    if not migration_url:
        pytest.skip(
            "Set MIGRATION_TEST_DATABASE_URL to a disposable, empty PostgreSQL database; "
            "the configured DATABASE_URL may point at a shared Neon database."
        )

    monkeypatch.setenv("DATABASE_URL", migration_url)
    engine = create_engine(migration_url)
    try:
        with engine.connect() as connection:
            assert inspect(connection).get_table_names(schema="public") == []
    finally:
        engine.dispose()

    alembic_config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(alembic_config, "head")
    command.downgrade(alembic_config, "-1")
    command.upgrade(alembic_config, "head")
