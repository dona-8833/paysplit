"""Admin console routes: /admin/auth (sign-in and sessions) and /admin/me (FR-29, FR-33).

The data routes (overview, users, salary payments, pay-ins) live in their own modules and are
included in `router` below.
"""

import re
from collections.abc import Callable
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, Query, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import request_ip
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.db.session import get_db
from app.modules.admin import activity, auth_service
from app.modules.admin.common import (
    ROLE_LABELS,
    aware,
    decode_family,
    mask_phone,
    permissions_for,
    record,
    require_allowed_ip,
    require_configured,
)
from app.modules.admin.deps import require_admin, require_permission, step_up_token
from app.modules.admin.models import Admin
from app.modules.admin.overview import router as overview_router
from app.modules.admin.payins_router import router as payins_router
from app.modules.admin.reads import router as reads_router
from app.modules.admin.schemas import (
    AcceptInviteRequest,
    EmailRequest,
    EnrolConfirmRequest,
    MfaTokenRequest,
    PasswordChangeRequest,
    ProfileUpdate,
    ResetPasswordRequest,
    SignInRequest,
    StepUpRequest,
    TokenRequest,
    VerifyRequest,
)
from app.modules.auth.router import require_allowed_origin

router = APIRouter(prefix="/admin", tags=["admin"])
auth_router = APIRouter(prefix="/admin/auth", tags=["admin-auth"])

REFRESH_COOKIE = "ps_admin_refresh"
# Only the admin auth routes ever receive the admin refresh token; the customer app never does.
REFRESH_COOKIE_PATH = "/api/v1/admin/auth"
NG_PHONE = re.compile(r"^\+234[789][01]\d{8}$")


def _guard(request: Request) -> str:
    require_configured()
    ip = request_ip(request)
    require_allowed_ip(ip)
    return ip


def _keep_failures[T](session: Session, action: Callable[[], T]) -> T:
    """Runs a sign-in step; on refusal, commits what it recorded (attempts, audit) and re-raises."""
    try:
        return action()
    except AppError:
        session.commit()
        raise


def _cookie_options() -> dict[str, object]:
    settings = get_settings()
    return {
        "path": REFRESH_COOKIE_PATH,
        "secure": settings.cookie_secure,
        "httponly": True,
        "samesite": settings.cookie_samesite,
    }


def _partition_if_cross_site(response: Response) -> None:
    if get_settings().cookie_samesite != "none":
        return
    for index in range(len(response.raw_headers) - 1, -1, -1):
        name, value = response.raw_headers[index]
        if name == b"set-cookie" and value.startswith(f"{REFRESH_COOKIE}=".encode()):
            response.raw_headers[index] = (name, value + b"; Partitioned")
            return


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        max_age=get_settings().admin_session_max_hours * 3600,
        **_cookie_options(),  # type: ignore[arg-type]
    )
    _partition_if_cross_site(response)


def _clear_cookie(response: Response) -> None:
    response.delete_cookie(REFRESH_COOKIE, **_cookie_options())  # type: ignore[arg-type]
    _partition_if_cross_site(response)


def me_out(session: Session, admin: Admin, family: UUID | None) -> dict[str, object]:
    settings = get_settings()
    current = auth_service.current_session(session, family) if family else None
    absolute = aware(current.expires_at).isoformat() if current is not None else None
    return {
        "id": str(admin.id),
        "email": admin.email,
        "first_name": admin.first_name,
        "last_name": admin.last_name,
        "phone_e164": admin.phone_e164,
        "phone_masked": mask_phone(admin.phone_e164),
        "role": admin.role,
        "role_label": ROLE_LABELS.get(admin.role, admin.role.title()),
        "permissions": permissions_for(admin),
        "mfa_enabled": admin.totp_enabled_at is not None,
        "mfa_enabled_at": admin.totp_enabled_at.isoformat() if admin.totp_enabled_at else None,
        "recovery_codes_remaining": auth_service.recovery_codes_remaining(session, admin),
        "last_sign_in_at": admin.last_sign_in_at.isoformat() if admin.last_sign_in_at else None,
        "password_changed_at": (
            admin.password_changed_at.isoformat() if admin.password_changed_at else None
        ),
        "session": {
            "idle_timeout_seconds": settings.admin_session_idle_minutes * 60,
            "absolute_expires_at": absolute,
        },
    }


def _session_response(
    session: Session, admin: Admin, issued: auth_service.IssuedSession, **extra: object
) -> JSONResponse:
    body = {
        "access_token": issued.access_token,
        "token_type": "bearer",
        "expires_in": issued.expires_in,
        "admin": me_out(session, admin, issued.family_id),
        **extra,
    }
    response = JSONResponse(body, headers={"Cache-Control": "no-store"})
    _set_cookie(response, issued.refresh_token)
    return response


# --- /admin/auth -------------------------------------------------------------------------------


@auth_router.post("/sign-in")
def sign_in(
    data: SignInRequest, request: Request, session: Session = Depends(get_db)
) -> JSONResponse:
    ip = _guard(request)
    step, token, ttl = _keep_failures(
        session, lambda: auth_service.sign_in(session, str(data.email), data.password, ip)
    )
    session.commit()
    return JSONResponse(
        {"next": step, "mfa_token": token, "expires_in": ttl}, headers={"Cache-Control": "no-store"}
    )


@auth_router.post("/mfa/enrol/start")
def enrol_start(
    data: MfaTokenRequest, request: Request, session: Session = Depends(get_db)
) -> JSONResponse:
    _guard(request)
    body = auth_service.enrol_start(session, data.mfa_token)
    session.commit()
    return JSONResponse(body, headers={"Cache-Control": "no-store"})


@auth_router.post("/mfa/enrol/confirm")
def enrol_confirm(
    data: EnrolConfirmRequest, request: Request, session: Session = Depends(get_db)
) -> JSONResponse:
    ip = _guard(request)
    admin, issued, codes = _keep_failures(
        session,
        lambda: auth_service.enrol_confirm(
            session, data.mfa_token, data.code, ip, request.headers.get("user-agent")
        ),
    )
    session.commit()
    return _session_response(session, admin, issued, recovery_codes=codes)


@auth_router.post("/mfa/verify")
def verify(
    data: VerifyRequest, request: Request, session: Session = Depends(get_db)
) -> JSONResponse:
    ip = _guard(request)
    admin, issued = _keep_failures(
        session,
        lambda: auth_service.verify(
            session,
            data.mfa_token,
            data.code,
            data.recovery_code,
            ip,
            request.headers.get("user-agent"),
        ),
    )
    session.commit()
    return _session_response(session, admin, issued)


@auth_router.post("/refresh", dependencies=[Depends(require_allowed_origin)])
def refresh(
    request: Request,
    session: Session = Depends(get_db),
    ps_admin_refresh: str | None = Cookie(default=None),
) -> JSONResponse:
    ip = _guard(request)
    try:
        admin, issued = auth_service.refresh(
            session, ps_admin_refresh, ip, request.headers.get("user-agent")
        )
    except AppError as error:
        session.commit()
        body = {"code": error.code, "message": error.message, "fields": error.fields}
        response = JSONResponse(status_code=error.status_code, content={"error": body})
        _clear_cookie(response)
        return response
    session.commit()
    return _session_response(session, admin, issued)


@auth_router.post("/sign-out", status_code=204, dependencies=[Depends(require_allowed_origin)])
def sign_out(
    request: Request,
    session: Session = Depends(get_db),
    ps_admin_refresh: str | None = Cookie(default=None),
) -> Response:
    ip = request_ip(request)
    family = decode_family(request.headers.get("authorization"))
    auth_service.sign_out(session, ps_admin_refresh, family, ip)
    session.commit()
    response = Response(status_code=204)
    _clear_cookie(response)
    return response


@auth_router.post("/forgot-password", status_code=202)
def forgot_password(
    data: EmailRequest, request: Request, session: Session = Depends(get_db)
) -> dict[str, str]:
    ip = _guard(request)
    auth_service.forgot_password(session, str(data.email), ip)
    session.commit()
    return {"message": "If that email belongs to an admin, a reset link is on its way."}


@auth_router.post("/reset-password/check")
def check_reset(
    data: TokenRequest, request: Request, session: Session = Depends(get_db)
) -> dict[str, object]:
    _guard(request)
    return auth_service.check_reset(session, data.token)


@auth_router.post("/reset-password", status_code=204)
def reset_password(
    data: ResetPasswordRequest, request: Request, session: Session = Depends(get_db)
) -> Response:
    ip = _guard(request)
    _keep_failures(
        session,
        lambda: auth_service.reset_password(
            session,
            data.token,
            data.new_password,
            data.confirm_password,
            data.code,
            data.recovery_code,
            ip,
        ),
    )
    session.commit()
    return Response(status_code=204)


@auth_router.post("/invite/accept")
def accept_invite(
    data: AcceptInviteRequest, request: Request, session: Session = Depends(get_db)
) -> JSONResponse:
    ip = _guard(request)
    token, ttl = auth_service.accept_invite(
        session, data.token, data.new_password, data.confirm_password, ip
    )
    session.commit()
    return JSONResponse(
        {"next": "mfa_enrol", "mfa_token": token, "expires_in": ttl},
        headers={"Cache-Control": "no-store"},
    )


@auth_router.post("/step-up")
def step_up(
    data: StepUpRequest,
    request: Request,
    admin: Admin = Depends(require_admin),
    session: Session = Depends(get_db),
) -> JSONResponse:
    ip = request_ip(request)
    token, ttl = _keep_failures(
        session, lambda: auth_service.step_up(session, admin, data.password, data.code, ip)
    )
    session.commit()
    return JSONResponse(
        {"step_up_token": token, "expires_in": ttl}, headers={"Cache-Control": "no-store"}
    )


# --- /admin/me ---------------------------------------------------------------------------------

me_router = APIRouter()


@me_router.get("/me")
def get_me(
    request: Request,
    admin: Admin = Depends(require_admin),
    session: Session = Depends(get_db),
) -> dict[str, object]:
    return me_out(session, admin, request.state.admin_session_family)


@me_router.patch("/me")
def update_me(
    data: ProfileUpdate,
    request: Request,
    admin: Admin = Depends(require_permission("self_manage")),
    session: Session = Depends(get_db),
    step_up: str | None = Depends(step_up_token),
) -> dict[str, object]:
    ip = request_ip(request)
    changed: list[str] = []
    if data.phone is not None:
        phone = data.phone.strip() or None
        if phone is not None and not NG_PHONE.match(phone):
            message = "Enter a Nigerian mobile number, like +2348031234567."
            raise AppError("INVALID_PHONE", message, 422, fields={"phone": message})
        if phone != admin.phone_e164:
            auth_service.consume_step_up(session, admin, step_up)
            admin.phone_e164 = phone
            changed.append("phone")
    for field in ("first_name", "last_name"):
        value = getattr(data, field)
        if value is not None and value.strip() and value.strip() != getattr(admin, field):
            setattr(admin, field, value.strip())
            changed.append(field)
    if changed:
        record(session, "admin.profile_updated", admin.id, ip, metadata={"fields": changed})
    session.commit()
    return me_out(session, admin, request.state.admin_session_family)


@me_router.put("/me/password")
def change_password(
    data: PasswordChangeRequest,
    request: Request,
    admin: Admin = Depends(require_permission("self_manage")),
    session: Session = Depends(get_db),
) -> JSONResponse:
    ip = request_ip(request)
    token, ttl = _keep_failures(
        session,
        lambda: auth_service.change_password(
            session,
            admin,
            request.state.admin_session_family,
            data.current_password,
            data.new_password,
            data.confirm_password,
            data.code,
            ip,
        ),
    )
    session.commit()
    return JSONResponse(
        {"access_token": token, "token_type": "bearer", "expires_in": ttl},
        headers={"Cache-Control": "no-store"},
    )


@me_router.post("/me/recovery-codes")
def recovery_codes(
    request: Request,
    admin: Admin = Depends(require_permission("self_manage")),
    session: Session = Depends(get_db),
    step_up: str | None = Depends(step_up_token),
) -> JSONResponse:
    auth_service.consume_step_up(session, admin, step_up)
    codes = auth_service.new_recovery_codes(session, admin)
    record(session, "admin.recovery_codes_created", admin.id, request_ip(request))
    session.commit()
    return JSONResponse({"recovery_codes": codes}, headers={"Cache-Control": "no-store"})


@me_router.get("/me/activity")
def my_activity(
    admin: Admin = Depends(require_admin),
    session: Session = Depends(get_db),
    cursor: str | None = Query(default=None, max_length=40),
    limit: int = Query(default=20, ge=1, le=50),
) -> dict[str, object]:
    return activity.page(session, admin, cursor, limit)


router.include_router(me_router)
router.include_router(overview_router)
router.include_router(reads_router)
router.include_router(payins_router)
