"""Authentication routes."""

from fastapi import APIRouter, BackgroundTasks, Cookie, Depends, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import current_user, request_ip
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.auth import service
from app.modules.auth.schemas import (
    EmailCodeRequest,
    EmailRequest,
    LoginRequest,
    RegisterRequest,
    RegisterResponse,
    SessionResponse,
    VerifyResponse,
)
from app.modules.notifications.service import send_account_exists, send_verification_code
from app.modules.users.models import User
from app.modules.users.repository import get_by_email
from app.modules.users.router import onboarding_response
from app.modules.users.schemas import OnboardingSummary, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "ps_refresh"
# Only the auth routes ever receive the refresh token.
REFRESH_COOKIE_PATH = "/api/v1/auth"


def set_refresh_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path=REFRESH_COOKIE_PATH,
        max_age=settings.refresh_token_ttl_days * 86400,
    )


def clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        REFRESH_COOKIE,
        path=REFRESH_COOKIE_PATH,
        secure=get_settings().cookie_secure,
        httponly=True,
        samesite="lax",
    )


def require_allowed_origin(request: Request) -> None:
    """
    Cookie-authenticated routes refuse cross-site callers. SameSite=Lax already keeps the cookie
    off cross-site POSTs; this also blocks same-site origins that aren't the frontend.
    """
    origin = request.headers.get("origin")
    if origin is not None and origin not in get_settings().cors_origins:
        raise AppError("ORIGIN_NOT_ALLOWED", "This request isn't allowed from this site.", 403)


def error_with_cleared_cookie(error: AppError) -> JSONResponse:
    body: dict[str, object] = {"code": error.code, "message": error.message, "fields": error.fields}
    response = JSONResponse(status_code=error.status_code, content={"error": body})
    clear_refresh_cookie(response)
    return response


def session_response(session: Session, user: User, access: str, expires: int) -> SessionResponse:
    return SessionResponse(
        access_token=access, token_type="bearer", expires_in=expires, user=as_out(session, user)
    )


def as_out(session: Session, user: User) -> UserOut:
    onboarding = onboarding_response(session, user)
    return UserOut(
        id=user.id,
        first_name=user.first_name,
        last_name=user.last_name,
        email=user.email,
        email_verified=user.email_verified_at is not None,
        kyc_status=user.kyc_status,
        created_at=user.created_at,
        onboarding=OnboardingSummary(
            next_step=onboarding.next_step, is_complete=onboarding.is_complete
        ),
    )


@router.post("/register", response_model=RegisterResponse, status_code=202)
def register(
    data: RegisterRequest,
    request: Request,
    background: BackgroundTasks,
    session: Session = Depends(get_db),
) -> RegisterResponse:
    email = str(data.email).lower()
    limiter.check(f"register:ip:{request_ip(request)}", 5, 3600)
    limiter.check(f"register:email:{email}", 3, 3600)
    user, token, code = service.register(session, data, request_ip(request))
    session.commit()
    if token and code:
        background.add_task(send_verification_code, user, code, token.id)
    elif user.email_verified_at is not None:
        background.add_task(send_account_exists, user, user.id)
    return RegisterResponse(email=email, verification="sent")


@router.post("/verify-email", response_model=VerifyResponse)
def verify(
    data: EmailCodeRequest, request: Request, response: Response, session: Session = Depends(get_db)
) -> VerifyResponse:
    user, access, expires, refresh = service.verify(
        session, str(data.email), data.code, request_ip(request)
    )
    session.commit()
    set_refresh_cookie(response, refresh)
    return VerifyResponse(
        access_token=access, token_type="bearer", expires_in=expires, user=as_out(session, user)
    )


@router.post("/verify-email/resend", status_code=202)
def resend(
    data: EmailRequest,
    request: Request,
    background: BackgroundTasks,
    session: Session = Depends(get_db),
) -> dict[str, str]:
    email = str(data.email).lower()
    limiter.check(f"resend:ip:{request_ip(request)}", 20, 3600)
    limiter.check(f"resend:email:{email}", 5, 3600)
    user = get_by_email(session, email)
    if user and user.email_verified_at is None:
        limiter.check(f"resend:cooldown:{email}", 1, 60)
        token, code = service.resend(session, user)
        session.commit()
        background.add_task(send_verification_code, user, code, token.id)
    return {"verification": "sent"}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user), session: Session = Depends(get_db)) -> UserOut:
    return as_out(session, user)


@router.post("/login", response_model=SessionResponse)
def login(
    data: LoginRequest, request: Request, response: Response, session: Session = Depends(get_db)
) -> SessionResponse:
    email = str(data.email).lower()
    ip = request_ip(request)
    limiter.check(f"login:ip:{ip}", 20, 900)
    limiter.check(f"login:email:{email}", 10, 900)
    try:
        user, access, expires, refresh = service.login(
            session, email, data.password, ip, request.headers.get("user-agent")
        )
    except AppError:
        session.commit()  # keep the failed-attempt audit record
        raise
    session.commit()
    set_refresh_cookie(response, refresh)
    return session_response(session, user, access, expires)


@router.post("/refresh", response_model=SessionResponse)
def refresh(
    request: Request,
    response: Response,
    session: Session = Depends(get_db),
    ps_refresh: str | None = Cookie(default=None),
) -> SessionResponse | JSONResponse:
    require_allowed_origin(request)
    ip = request_ip(request)
    limiter.check(f"refresh:ip:{ip}", 60, 60)
    try:
        user, access, expires, token = service.refresh(
            session, ps_refresh, ip, request.headers.get("user-agent")
        )
    except AppError as error:
        session.commit()  # a detected token reuse must stay revoked
        return error_with_cleared_cookie(error)
    session.commit()
    set_refresh_cookie(response, token)
    return session_response(session, user, access, expires)


@router.post("/logout", status_code=204)
def logout(
    request: Request,
    session: Session = Depends(get_db),
    ps_refresh: str | None = Cookie(default=None),
) -> Response:
    require_allowed_origin(request)
    service.logout(session, ps_refresh, request_ip(request))
    session.commit()
    response = Response(status_code=204)
    clear_refresh_cookie(response)
    return response
