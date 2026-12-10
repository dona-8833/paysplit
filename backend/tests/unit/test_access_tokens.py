"""Access-token (JWT) issuing and checking, and the startup guard on signing secrets."""

import time
import warnings
from uuid import uuid4

import jwt
import pytest
from pydantic import ValidationError

from app.core.config import DEFAULT_JWT_SECRET, Settings, get_settings
from app.core.security import (
    JWT_AUDIENCE,
    JWT_ISSUER,
    create_access_token,
    decode_access_token,
)


def claims(**overrides: object) -> dict[str, object]:
    now = int(time.time())
    return {
        "sub": str(uuid4()),
        "aud": JWT_AUDIENCE,
        "iss": JWT_ISSUER,
        "iat": now,
        "exp": now + 60,
        "tv": 0,
        **overrides,
    }


def sign(payload: dict[str, object], secret: str | None = None, algorithm: str = "HS256") -> str:
    with warnings.catch_warnings():
        # Signing HS512 with the dev secret is deliberate here (to check it's rejected).
        warnings.simplefilter("ignore", jwt.warnings.InsecureKeyLengthWarning)
        return jwt.encode(payload, secret or get_settings().jwt_secret, algorithm=algorithm)


def test_round_trips_the_user_and_token_version() -> None:
    user_id = uuid4()
    token, ttl = create_access_token(user_id, 3)

    decoded = decode_access_token(token)

    assert decoded is not None
    assert decoded["sub"] == str(user_id)
    assert decoded["tv"] == 3
    assert decoded["iss"] == JWT_ISSUER
    assert ttl == get_settings().access_token_ttl_minutes * 60


@pytest.mark.parametrize(
    "token",
    [
        pytest.param(sign(claims(), secret="x" * 40), id="wrong secret"),
        pytest.param(sign(claims(exp=int(time.time()) - 60)), id="expired"),
        pytest.param(sign(claims(aud="paysplit-admin")), id="wrong audience"),
        pytest.param(sign(claims(iss="someone-else")), id="wrong issuer"),
        pytest.param(
            sign({k: v for k, v in claims().items() if k != "tv"}), id="missing token version"
        ),
        pytest.param(sign(claims(), algorithm="HS512"), id="other algorithm"),
        pytest.param(jwt.encode(claims(), None, algorithm="none"), id="unsigned"),
        pytest.param("not-a-token", id="garbage"),
    ],
)
def test_rejects_tokens_that_should_not_pass(token: str) -> None:
    assert decode_access_token(token) is None


def test_tolerates_small_clock_differences() -> None:
    assert decode_access_token(sign(claims(exp=int(time.time()) - 5))) is not None


def test_production_refuses_default_or_short_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("DATABASE_URL", "sqlite://")
    monkeypatch.setenv("TOKEN_HMAC_SECRET", "h" * 40)
    # Production also refuses the fake KYC provider; this test is about the token secrets.
    monkeypatch.setenv("KYC_PROVIDER", "didit")
    monkeypatch.setenv("PAYMENTS_PROVIDER", "paystack")
    monkeypatch.setenv("PAYSTACK_SECRET_KEY", "sk_test_" + "x" * 24)  # placeholder, not a real key
    monkeypatch.setenv("LIMITS", '{"NG": {"default": {"per_txn_minor": 100000}}}')

    monkeypatch.setenv("JWT_SECRET", DEFAULT_JWT_SECRET)
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(_env_file=None)

    monkeypatch.setenv("JWT_SECRET", "short")
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(_env_file=None)

    monkeypatch.setenv("JWT_SECRET", "j" * 40)
    assert Settings(_env_file=None).jwt_secret == "j" * 40


def test_development_may_use_the_built_in_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("DATABASE_URL", "sqlite://")
    monkeypatch.delenv("JWT_SECRET", raising=False)
    assert Settings(_env_file=None).jwt_secret == DEFAULT_JWT_SECRET


def test_production_may_issue_its_own_salary_accounts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("DATABASE_URL", "sqlite://")
    monkeypatch.setenv("TOKEN_HMAC_SECRET", "h" * 40)
    monkeypatch.setenv("JWT_SECRET", "j" * 40)
    monkeypatch.setenv("KYC_PROVIDER", "didit")
    monkeypatch.setenv("LIMITS", '{"NG": {"default": {"per_txn_minor": 100000}}}')
    monkeypatch.setenv("PAYMENTS_PROVIDER", "internal")
    assert Settings(_env_file=None).payments_provider == "internal"
