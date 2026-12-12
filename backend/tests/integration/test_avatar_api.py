"""Profile photo: upload, replace and remove; anything that isn't a small image is refused."""

import base64

import pytest
from fastapi.testclient import TestClient
from split_helpers import make_user
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.modules.users.avatar import MAX_BYTES
from app.modules.users.models import User

URL = "/api/v1/me/avatar"
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def data_url(data: bytes, kind: str = "image/jpeg") -> str:
    return f"data:{kind};base64,{base64.b64encode(data).decode()}"


@pytest.fixture
def user(db_session: Session) -> User:
    return make_user(db_session)


@pytest.fixture
def api(client: TestClient, user: User) -> TestClient:
    token, _ = create_access_token(user.id, user.token_version)
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def test_a_new_account_has_no_photo_until_one_is_uploaded(api: TestClient) -> None:
    assert api.get(URL).json() == {"avatar_url": None, "updated_at": None}

    saved = api.put(URL, json={"image": data_url(JPEG)})
    assert saved.status_code == 200, saved.text
    assert saved.json()["avatar_url"] == data_url(JPEG)
    assert api.get(URL).json()["avatar_url"] == data_url(JPEG)

    # Replacing it keeps one photo; the type comes from the bytes, not the label.
    api.put(URL, json={"image": data_url(PNG, "image/jpeg")})
    assert api.get(URL).json()["avatar_url"] == data_url(PNG, "image/png")

    assert api.delete(URL).status_code == 204
    assert api.get(URL).json()["avatar_url"] is None
    assert api.delete(URL).status_code == 204  # removing twice is harmless


@pytest.mark.parametrize(
    "value",
    [
        data_url(b"<svg onload=alert(1)>", "image/svg+xml"),
        data_url(b"GIF89a" + b"\x00" * 10, "image/gif"),
        "https://example.com/photo.jpg",
        "data:image/jpeg;base64,!!!",
    ],
)
def test_only_jpeg_png_or_webp_photos_are_accepted(api: TestClient, value: str) -> None:
    response = api.put(URL, json={"image": value})
    assert response.status_code == 422
    assert "image" in response.json()["error"]["fields"]


def test_a_photo_over_the_limit_is_refused(api: TestClient) -> None:
    response = api.put(URL, json={"image": data_url(JPEG + b"\x00" * MAX_BYTES)})
    assert response.status_code == 422
    assert api.get(URL).json()["avatar_url"] is None


def test_photos_belong_to_their_own_user(
    api: TestClient, client: TestClient, db_session: Session
) -> None:
    api.put(URL, json={"image": data_url(JPEG)})
    other = make_user(db_session)
    token, _ = create_access_token(other.id, other.token_version)
    response = client.get(URL, headers={"Authorization": f"Bearer {token}"})
    assert response.json()["avatar_url"] is None
