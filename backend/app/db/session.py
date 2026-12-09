from collections.abc import Generator

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

engine: Engine | None = None
SessionLocal: sessionmaker[Session] | None = None


def initialize_engine() -> Engine:
    global SessionLocal, engine

    if engine is None:
        settings = get_settings()
        engine = create_engine(
            settings.database_url,
            pool_pre_ping=True,
            pool_size=5,
            max_overflow=5,
        )
        SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    return engine


def dispose_engine() -> None:
    global SessionLocal, engine

    if engine is not None:
        engine.dispose()
        engine = None
        SessionLocal = None


def get_db() -> Generator[Session, None, None]:
    initialize_engine()
    if SessionLocal is None:
        raise RuntimeError("Database session factory was not initialized.")

    with SessionLocal() as session:
        yield session
