from app.main import create_app


def test_app_factory_sets_application_title() -> None:
    app = create_app()

    assert app.title == "PaySplit API"
    assert "/health/db" in app.openapi()["paths"]
