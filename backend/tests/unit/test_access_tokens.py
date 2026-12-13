"""Access-token (JWT) issuing and checking, and the startup guard on signing secrets."""

import base64
import json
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

#: Test-only stand-ins for the secrets production must set (never real values).
OWN_ENC_KEY = base64.urlsafe_b64encode(bytes(range(32))).decode()
GUARDED_ENV = {
    "ADMIN_JWT_SECRET": "a" * 40,
    "IDENTITY_HMAC_KEY": "i" * 40,
    "BENEFICIARY_HMAC_KEY": "b" * 40,
    "UNSUBSCRIBE_TOKEN_SECRET": "u" * 40,
    "BENEFICIARY_ENC_KEYS": json.dumps({"k1": OWN_ENC_KEY}),
    "BENEFICIARY_ENC_ACTIVE_KEY_ID": "k1",
}


def set_guarded(monkeypatch: pytest.MonkeyPatch, **overrides: str | None) -> None:
    for name, value in {**GUARDED_ENV, **overrides}.items():
        if value is None:
            monkeypatch.delenv(name, raising=False)
        else:
            monkeypatch.setenv(name, value)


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
        pytest.param(jwt.encode(claims(), "", algorithm="none"), id="unsigned"),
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
    set_guarded(monkeypatch)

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
    set_guarded(monkeypatch)
    assert Settings(_env_file=None).payments_provider == "internal"


def production_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("DATABASE_URL", "sqlite://")
    monkeypatch.setenv("TOKEN_HMAC_SECRET", "h" * 40)
    monkeypatch.setenv("JWT_SECRET", "j" * 40)
    monkeypatch.setenv("KYC_PROVIDER", "didit")
    monkeypatch.setenv("LIMITS", '{"NG": {"default": {"per_txn_minor": 100000}}}')
    monkeypatch.setenv("PAYMENTS_PROVIDER", "internal")


@pytest.mark.parametrize(
    "name",
    ["ADMIN_JWT_SECRET", "IDENTITY_HMAC_KEY", "BENEFICIARY_HMAC_KEY", "UNSUBSCRIBE_TOKEN_SECRET"],
)
def test_production_refuses_built_in_or_short_guarded_secrets(
    monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    production_env(monkeypatch)
    set_guarded(monkeypatch, **{name: None})  # unset: the in-code default would be used
    with pytest.raises(ValidationError, match=name):
        Settings(_env_file=None)
    set_guarded(monkeypatch, **{name: "short"})
    with pytest.raises(ValidationError, match=name):
        Settings(_env_file=None)


@pytest.mark.parametrize(
    ("keys", "active"),
    [
        pytest.param(None, None, id="unset: the zero key"),
        pytest.param(
            {"default": base64.urlsafe_b64encode(bytes(32)).decode()}, "default", id="zero"
        ),
        pytest.param(
            {"k1": OWN_ENC_KEY, "old": base64.urlsafe_b64encode(bytes(32)).decode()},
            "k1",
            id="zero kept as old",
        ),
        pytest.param({"k1": "dG9vLXNob3J0"}, "k1", id="not 32 bytes"),
        pytest.param({"k1": OWN_ENC_KEY}, "k2", id="active id missing"),
    ],
)
def test_production_refuses_unsafe_encryption_keys(
    monkeypatch: pytest.MonkeyPatch, keys: dict[str, str] | None, active: str | None
) -> None:
    production_env(monkeypatch)
    set_guarded(
        monkeypatch,
        BENEFICIARY_ENC_KEYS=None if keys is None else json.dumps(keys),
        BENEFICIARY_ENC_ACTIVE_KEY_ID=active,
    )
    with pytest.raises(ValidationError, match="BENEFICIARY_ENC"):
        Settings(_env_file=None)


def test_production_starts_with_its_own_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    production_env(monkeypatch)
    set_guarded(monkeypatch)
    settings = Settings(_env_file=None)
    assert settings.admin_jwt_secret == GUARDED_ENV["ADMIN_JWT_SECRET"]
    assert settings.beneficiary_enc_keys == {"k1": OWN_ENC_KEY}
