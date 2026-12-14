"""Authentication routes."""

from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Cookie, Depends, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import current_session_family, current_user, request_ip
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.audit.service import record
from app.modules.auth import service, step_up
from app.modules.auth.schemas import (
    EmailCodeRequest,
    EmailRequest,
    LoginRequest,
    PasswordChangeRequest,
    RegisterRequest,
    RegisterResponse,
    ResetCheckResponse,
    ResetPasswordRequest,
    ResetTokenRequest,
    SessionResponse,
    StepUpRequest,
    StepUpResponse,
    VerifyResponse,
)
from app.modules.demo import service as demo
from app.modules.notifications.service import (
    notify,
    send_account_exists,
    send_password_reset,
    send_verification_code,
)
from app.modules.users.models import User
from app.modules.users.repository import get_by_email
from app.modules.users.router import onboarding_response
from app.modules.users.schemas import OnboardingSummary, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "ps_refresh"
# Only the auth routes ever receive the refresh token.
REFRESH_COOKIE_PATH = "/api/v1/auth"


def _cookie_options() -> dict[str, object]:
    settings = get_settings()
    return {
        "path": REFRESH_COOKIE_PATH,
        "secure": settings.cookie_secure,
        "httponly": True,
        "samesite": settings.cookie_samesite,
    }


def _partition_if_cross_site(response: Response) -> None:
    """
    Cross-site cookies are marked Partitioned (CHIPS): kept per frontend site, so browsers that
    block ordinary third-party cookies still keep this one. Added by hand because Starlette's
    `partitioned=` option needs Python 3.14.
    """
    if get_settings().cookie_samesite != "none":
        return
    for index in range(len(response.raw_headers) - 1, -1, -1):
        name, value = response.raw_headers[index]
        if name == b"set-cookie" and value.startswith(f"{REFRESH_COOKIE}=".encode()):
            response.raw_headers[index] = (name, value + b"; Partitioned")
            return


def set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        max_age=get_settings().refresh_token_ttl_days * 86400,
        **_cookie_options(),  # type: ignore[arg-type]
    )
    _partition_if_cross_site(response)


def clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(REFRESH_COOKIE, **_cookie_options())  # type: ignore[arg-type]
    _partition_if_cross_site(response)


def require_allowed_origin(request: Request) -> None:
    """
    Cookie-authenticated routes only answer the frontend. With SameSite=Lax the browser already
    keeps the cookie off other sites' POSTs; with SameSite=None it doesn't, so the Origin header
    (which browsers always send on cross-site POSTs) becomes the CSRF check and is then required.
    """
    settings = get_settings()
    origin = request.headers.get("origin")
    if origin is None and settings.cookie_samesite == "none":
        raise AppError("ORIGIN_NOT_ALLOWED", "This request isn't allowed from this site.", 403)
    if origin is not None and origin not in settings.cors_origins:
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
        is_demo=demo.is_demo(user),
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
    email = str(data.email).lower()
    ip = request_ip(request)
    # A 6-digit code must not be guessable: cap tries per address and per caller.
    limiter.check(f"verify:ip:{ip}", 30, 900)
    limiter.check(f"verify:email:{email}", 10, 900)
    try:
        user, access, expires, refresh = service.verify(session, email, data.code, ip)
    except AppError:
        # Keep the failed attempt (five wrong codes void the code) and its audit entry.
        session.commit()
        raise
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


@router.post("/step-up", response_model=StepUpResponse)
def create_step_up(
    data: StepUpRequest,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(get_db),
) -> StepUpResponse:
    """Re-confirms the password; the token it returns authorises one sensitive change."""
    ip = request_ip(request)
    limiter.check(f"step_up:user:{user.id}", 5, 900)
    try:
        service.check_password(session, user, data.password, ip, "step_up")
    except AppError:
        session.commit()  # keep the audit record of the failed attempt
        raise
    token, ttl = step_up.issue(session, user)
    record(session, "auth.step_up", user.id, ip)
    session.commit()
    return StepUpResponse(step_up_token=token, expires_in=ttl)


@router.put("/password", status_code=204)
def change_password(
    data: PasswordChangeRequest,
    request: Request,
    user: User = Depends(current_user),
    family: UUID | None = Depends(current_session_family),
    session: Session = Depends(get_db),
) -> Response:
    """
    Changes the password and signs every other device out. This device keeps its refresh
    session: its current access token stops working, and the client refreshes from the cookie.
    """
    ip = request_ip(request)
    limiter.check(f"password_change:user:{user.id}", 5, 900)
    try:
        service.change_password(session, user, data.current_password, data.new_password, ip, family)
    except AppError:
        session.commit()
        raise
    session.commit()
    return Response(status_code=204)


@router.post("/forgot-password", status_code=202)
def forgot_password(
    data: EmailRequest,
    request: Request,
    background: BackgroundTasks,
    session: Session = Depends(get_db),
) -> dict[str, str]:
    """Always 202 with the same body, whether or not the email has an account."""
    email = str(data.email).strip().lower()
    ip = request_ip(request)
    limiter.check(f"forgot:ip:{ip}", 10, 3600)
    limiter.check(f"forgot:email:{email}", 3, 3600)
    issued = service.forgot_password(session, email, ip)
    if issued:
        user, raw, token = issued
        row = notify(session, user, "password_reset", f"password_reset:{token.id}")
        session.commit()
        minutes = get_settings().password_reset_ttl_minutes
        background.add_task(
            send_password_reset, user, service.reset_link(raw), minutes, row.id if row else token.id
        )
    else:
        session.commit()
    return {"reset": "sent"}


@router.post("/reset-password/check", response_model=ResetCheckResponse)
def check_reset_password(
    data: ResetTokenRequest, request: Request, session: Session = Depends(get_db)
) -> ResetCheckResponse:
    limiter.check(f"reset:ip:{request_ip(request)}", 30, 3600)
    return ResetCheckResponse(valid=True, email_masked=service.check_reset(session, data.token))


@router.post("/reset-password", status_code=204)
def reset_password(
    data: ResetPasswordRequest, request: Request, session: Session = Depends(get_db)
) -> Response:
    """Sets a new password from a reset link. Every device is signed out; sign in again."""
    ip = request_ip(request)
    limiter.check(f"reset:ip:{ip}", 30, 3600)
    service.reset_password(session, data.token, data.new_password, ip)
    session.commit()
    return Response(status_code=204)
