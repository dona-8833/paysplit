from datetime import timedelta
from types import SimpleNamespace
from typing import cast
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.security import generate_code, hash_code, utc_now
from app.modules.auth import service


def test_generated_verification_code_is_six_digits() -> None:
    assert generate_code().isdigit()
    assert len(generate_code()) == 6


def test_code_hash_is_stable_for_user_and_purpose_but_separated_by_user() -> None:
    first_user, second_user = uuid4(), uuid4()

    first_hash = hash_code(first_user, "verify_email", "123456")

    assert hash_code(first_user, "verify_email", "123456") == first_hash
    assert hash_code(second_user, "verify_email", "123456") != first_hash
    assert hash_code(first_user, "reset_password", "123456") != first_hash


def test_verification_compares_code_hash_with_constant_time_compare(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_id = uuid4()
    code = "123456"
    user = SimpleNamespace(id=user_id, email_verified_at=None, token_version=0)
    token = SimpleNamespace(
        token_hash=hash_code(user_id, "verify_email", code),
        expires_at=utc_now() + timedelta(minutes=15),
        failed_attempts=0,
        invalidated_at=None,
        used_at=None,
    )
    compared: list[tuple[str, str]] = []
    real_compare_digest = service.hmac.compare_digest

    def compare_digest(left: str, right: str) -> bool:
        compared.append((left, right))
        return real_compare_digest(left, right)

    class FakeSession:
        def scalar(self, *_: object) -> object:
            return token

        def add(self, _: object) -> None:
            pass

    monkeypatch.setattr(service, "get_by_email", lambda *_: user)
    monkeypatch.setattr(service, "record", lambda *_: None)
    monkeypatch.setattr(service.hmac, "compare_digest", compare_digest)

    service.verify(cast(Session, FakeSession()), "ada@example.com", code, "127.0.0.1")

    assert compared == [(token.token_hash, token.token_hash)]


def test_wrong_code_also_uses_constant_time_compare(monkeypatch: pytest.MonkeyPatch) -> None:
    user_id = uuid4()
    user = SimpleNamespace(id=user_id, email_verified_at=None)
    token = SimpleNamespace(
        token_hash=hash_code(user_id, "verify_email", "123456"),
        expires_at=utc_now() + timedelta(minutes=15),
        failed_attempts=0,
        invalidated_at=None,
    )
    calls = 0
    real_compare_digest = service.hmac.compare_digest

    def compare_digest(left: str, right: str) -> bool:
        nonlocal calls
        calls += 1
        return real_compare_digest(left, right)

    class FakeSession:
        def scalar(self, *_: object) -> object:
            return token

    monkeypatch.setattr(service, "get_by_email", lambda *_: user)
    monkeypatch.setattr(service, "record", lambda *_: None)
    monkeypatch.setattr(service.hmac, "compare_digest", compare_digest)

    with pytest.raises(AppError) as error:
        service.verify(cast(Session, FakeSession()), "ada@example.com", "654321", "127.0.0.1")

    assert error.value.message == "The verification code is invalid or expired."
    assert calls == 1
