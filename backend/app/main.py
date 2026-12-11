import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

from app.api.health import router as health_router
from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.exceptions import AppError, app_error_handler
from app.core.http_security import SecurityHeadersMiddleware
from app.db.session import dispose_engine, initialize_engine
from app.integrations.kyc.base import ProviderError, ProviderTimeout
from app.modules.kyc.jurisdictions import validate_workflows

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    validate_workflows()
    initialize_engine()
    try:
        yield
    finally:
        dispose_engine()


def add_cors(app: FastAPI, settings: Settings) -> None:
    """Let the web app call the API from its own origin, sending the refresh cookie.

    Credentials need exact origins (a "*" wildcard is rejected by browsers), and Retry-After
    must be exposed or the frontend cannot read how long to wait after a 429.
    """
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "Accept",
            "Idempotency-Key",
            "X-Step-Up-Token",
        ],
        # The frontend shows X-Request-ID as a support reference when something fails.
        expose_headers=["Retry-After", "X-Request-ID"],
        max_age=600,
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    active_settings = settings or get_settings()
    production = active_settings.environment.lower() == "production"
    app = FastAPI(
        title="PaySplit API",
        lifespan=lifespan,
        docs_url=None if production else "/docs",
        redoc_url=None if production else "/redoc",
        openapi_url=None if production else "/openapi.json",
    )
    # Added first so CORS wraps it: a 500 built there still gets CORS headers, so the browser can
    # read the error and its X-Request-ID.
    app.add_middleware(SecurityHeadersMiddleware)
    add_cors(app, active_settings)
    if production and active_settings.trusted_hosts:
        app.add_middleware(
            TrustedHostMiddleware, allowed_hosts=active_settings.trusted_hosts.split(",")
        )
    app.add_exception_handler(AppError, app_error_handler)

    async def http_error_handler(_: Request, exc: Exception) -> JSONResponse:
        if not isinstance(exc, HTTPException):
            raise exc
        code = "UNAUTHORIZED" if exc.status_code == 401 else "HTTP_ERROR"
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": code, "message": str(exc.detail), "fields": None}},
        )

    app.add_exception_handler(HTTPException, http_error_handler)

    async def provider_error_handler(_: Request, exc: Exception) -> JSONResponse:
        if not isinstance(exc, ProviderError):
            raise exc
        # The message carries the provider's status code and short error detail, never request data.
        logger.error("KYC provider call failed: %s", exc)
        return JSONResponse(
            status_code=503 if isinstance(exc, ProviderTimeout) else 502,
            content={
                "error": {
                    "code": "KYC_PROVIDER_UNAVAILABLE",
                    "message": "Verification is temporarily unavailable. Please try again shortly.",
                    "fields": None,
                }
            },
        )

    app.add_exception_handler(ProviderError, provider_error_handler)

    async def validation_handler(_: Request, exc: Exception) -> JSONResponse:
        if not isinstance(exc, RequestValidationError):
            raise exc
        fields: dict[str, str] = {}
        for error in exc.errors():
            location = error.get("loc", ())
            field = str(location[-1]) if location else "body"
            ctx = error.get("ctx", {})
            custom = ctx.get("fields") if isinstance(ctx, dict) else None
            fields.update(
                custom if isinstance(custom, dict) else {field: error.get("msg", "Invalid value")}
            )
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Request validation failed.",
                    "fields": fields,
                }
            },
        )

    app.add_exception_handler(RequestValidationError, validation_handler)
    app.include_router(health_router)
    app.include_router(api_router, prefix="/api/v1")
    return app


app = create_app()
