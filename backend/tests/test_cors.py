from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

FRONTEND = "http://localhost:5173"


def make_client(frontend_origin: str = FRONTEND) -> TestClient:
    settings = Settings(DATABASE_URL="sqlite://", frontend_origin=frontend_origin)
    return TestClient(create_app(settings))


def test_preflight_allows_the_frontend_with_credentials() -> None:
    response = make_client().options(
        "/api/v1/auth/register",
        headers={
            "Origin": FRONTEND,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,authorization",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == FRONTEND
    assert response.headers["access-control-allow-credentials"] == "true"
    assert "POST" in response.headers["access-control-allow-methods"]
    allowed_headers = response.headers["access-control-allow-headers"].lower()
    assert "authorization" in allowed_headers and "content-type" in allowed_headers


def test_error_responses_carry_cors_headers_and_expose_retry_after() -> None:
    response = make_client().get("/api/v1/auth/me", headers={"Origin": FRONTEND})

    assert response.status_code == 401
    assert response.headers["access-control-allow-origin"] == FRONTEND
    assert response.headers["access-control-allow-credentials"] == "true"
    exposed = response.headers["access-control-expose-headers"].lower()
    assert "retry-after" in exposed and "x-request-id" in exposed


def test_preflight_allows_step_up_and_idempotency_headers() -> None:
    response = make_client().options(
        "/api/v1/me/closure",
        headers={
            "Origin": FRONTEND,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-step-up-token,idempotency-key",
        },
    )

    assert response.status_code == 200
    allowed = response.headers["access-control-allow-headers"].lower()
    assert "x-step-up-token" in allowed and "idempotency-key" in allowed


def test_other_origins_are_not_allowed() -> None:
    client = make_client()

    preflight = client.options(
        "/api/v1/auth/register",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    simple = client.get("/api/v1/auth/me", headers={"Origin": "https://evil.example"})

    assert preflight.status_code == 400
    assert "access-control-allow-origin" not in preflight.headers
    assert "access-control-allow-origin" not in simple.headers


def test_several_origins_can_be_configured() -> None:
    settings = Settings(
        DATABASE_URL="sqlite://", frontend_origin=" http://localhost:5173/ , https://app.example "
    )
    assert settings.cors_origins == ["http://localhost:5173", "https://app.example"]

    response = make_client(settings.frontend_origin).get(
        "/api/v1/auth/me", headers={"Origin": "https://app.example"}
    )
    assert response.headers["access-control-allow-origin"] == "https://app.example"


def test_preflight_allows_the_idempotency_key_for_kyc_sessions() -> None:
    response = make_client().options(
        "/api/v1/kyc/sessions",
        headers={
            "Origin": FRONTEND,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type,idempotency-key",
        },
    )

    assert response.status_code == 200
    assert "idempotency-key" in response.headers["access-control-allow-headers"].lower()


def test_provider_failures_answer_with_json_and_cors_headers() -> None:
    from app.integrations.kyc.base import ProviderError

    app = create_app(Settings(DATABASE_URL="sqlite://", frontend_origin=FRONTEND))

    @app.get("/__test__/provider-down")
    def provider_down() -> None:
        raise ProviderError("Didit session creation failed: HTTP 403 no permission")

    response = TestClient(app).get("/__test__/provider-down", headers={"Origin": FRONTEND})

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "KYC_PROVIDER_UNAVAILABLE"
    assert response.headers["access-control-allow-origin"] == FRONTEND
