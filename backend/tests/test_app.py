from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_app_factory_sets_application_title() -> None:
    app = create_app()

    assert app.title == "PaySplit API"
    assert "/health/db" in app.openapi()["paths"]


def test_docs_allow_swagger_assets_without_relaxing_api_csp() -> None:
    client = TestClient(create_app(Settings(DATABASE_URL="sqlite://")))

    docs = client.get("/docs")
    assert docs.status_code == 200
    assert "https://cdn.jsdelivr.net" in docs.headers["content-security-policy"]
    assert "'unsafe-inline'" in docs.headers["content-security-policy"]

    api_response = client.get("/api/v1/auth/me")
    assert api_response.headers["content-security-policy"] == (
        "default-src 'none'; frame-ancestors 'none'"
    )
