from fastapi import Request
from fastapi.responses import JSONResponse


class AppError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        status_code: int,
        fields: dict[str, str] | None = None,
        headers: dict[str, str] | None = None,
        details: dict[str, object] | None = None,
    ) -> None:
        self.code, self.message, self.status_code, self.fields, self.headers, self.details = (
            code,
            message,
            status_code,
            fields,
            headers or {},
            details,
        )


async def app_error_handler(_: Request, error: Exception) -> JSONResponse:
    # Starlette types handlers with Exception; this one is only registered for AppError.
    if not isinstance(error, AppError):
        raise error
    body: dict[str, object] = {"code": error.code, "message": error.message, "fields": error.fields}
    if error.details is not None:
        body["details"] = error.details
    return JSONResponse(
        status_code=error.status_code,
        headers=error.headers,
        content={"error": body},
    )
