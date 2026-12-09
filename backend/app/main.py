from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.health import router as health_router
from app.api.v1.router import api_router
from app.db.session import dispose_engine, initialize_engine


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    initialize_engine()
    try:
        yield
    finally:
        dispose_engine()


def create_app() -> FastAPI:
    app = FastAPI(title="PaySplit API", lifespan=lifespan)
    app.include_router(health_router)
    app.include_router(api_router, prefix="/api/v1")
    return app


app = create_app()
