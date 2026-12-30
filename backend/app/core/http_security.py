import logging
from uuid import uuid4

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

logger = logging.getLogger(__name__)
MAX_REQUEST_ID = 128
DOCS_CSP = (
    "default-src 'none'; "
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "img-src 'self' data: https://fastapi.tiangolo.com; "
    "connect-src 'self'; "
    "frame-ancestors 'none'"
)


def _request_id(request: Request) -> str:
    """The caller's X-Request-ID if it's a short plain token, else a new one."""
    given = request.headers.get("X-Request-ID", "")
    if given and len(given) <= MAX_REQUEST_ID and all(c.isalnum() or c in "-_." for c in given):
        return given
    return str(uuid4())


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = _request_id(request)
        request.state.request_id = request_id
        try:
            response = await call_next(request)
        except Exception:
            # Unhandled errors: log with the request id, answer without any internal detail, and
            # give the id back so the user can quote it to support.
            logger.exception("Unhandled error (request %s)", request_id)
            response = JSONResponse(
                status_code=500,
                content={
                    "error": {
                        "code": "INTERNAL_ERROR",
                        "message": "Something went wrong. Please try again.",
                        "fields": None,
                        "details": {"request_id": request_id},
                    }
                },
            )
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Content-Security-Policy"] = (
            DOCS_CSP
            if request.url.path in {"/docs", "/redoc", "/docs/oauth2-redirect"}
            else "default-src 'none'; frame-ancestors 'none'"
        )
        if request.url.path.startswith("/api/") and request.headers.get("Authorization"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response
