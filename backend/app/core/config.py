import base64
import os
from pathlib import Path
from typing import Literal

from pydantic import Field, ValidationError, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]

# Environments allowed to run on the built-in development secrets.
DEVELOPMENT_ENVIRONMENTS = {"development", "test", "local"}
DEFAULT_JWT_SECRET = "development-jwt-secret-change-me"
DEFAULT_TOKEN_HMAC_SECRET = "development-token-hmac-secret-change-me"
# 32 bytes matches the HS256 key size; shorter keys are easier to brute-force from a token.
MIN_SECRET_LENGTH = 32
#: Further secrets whose built-in default is in the repo: outside development each must be set to
#: its own value. Admin tokens, identity and beneficiary HMACs, and unsubscribe links rest on them.
GUARDED_SECRETS = (
    "admin_jwt_secret",
    "identity_hmac_key",
    "beneficiary_hmac_key",
    "unsubscribe_token_secret",
)
#: The built-in beneficiary encryption key: 32 zero bytes, for development only.
ZERO_ENCRYPTION_KEY = base64.urlsafe_b64encode(bytes(32)).decode()


def _is_32_byte_key(value: str) -> bool:
    try:
        return len(base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))) == 32
    except ValueError:
        return False


class Settings(BaseSettings):
    app_name: str = "PaySplit API"
    environment: str = "development"
    database_url: str = Field(min_length=1, validation_alias="DATABASE_URL")
    # Browser origins allowed to call the API with credentials. Comma-separated for several,
    # e.g. "http://localhost:5173,https://app.paysplit.example".
    frontend_origin: str = "http://localhost:5173,http://127.0.0.1:5173"
    jwt_secret: str = Field(default=DEFAULT_JWT_SECRET, min_length=1, validation_alias="JWT_SECRET")
    token_hmac_secret: str = Field(
        default=DEFAULT_TOKEN_HMAC_SECRET,
        min_length=1,
        validation_alias="TOKEN_HMAC_SECRET",
    )
    email_code_ttl_minutes: int = 15
    #: How long a "forgot password" link works.
    password_reset_ttl_minutes: int = 30
    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 30
    cookie_secure: bool = False
    # SameSite for the refresh cookie. "lax" when the frontend and API share a site (or a proxy
    # puts them on one); "none" when they're on different sites, e.g. Vercel calling Render.
    # "none" needs COOKIE_SECURE=true and also marks the cookie Partitioned.
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    # Brevo transactional email API key (starts with "xkeysib-"). Empty: emails are skipped.
    brevo_api_key: str = ""
    # Must be a sender (or domain) verified in your Brevo account.
    email_from: str = "PaySplit <noreply@example.com>"
    kyc_provider: Literal["didit", "fake"] = "fake"
    didit_base_url: str = "https://verification.didit.me"
    didit_api_key: str = ""
    didit_webhook_secret: str = ""
    didit_webhook_secret_previous: str = ""
    #: Nigeria's Didit workflow (ID document scan, liveness, face match). The fallback for every
    #: method below that has no workflow of its own.
    didit_workflow_id_ng: str = ""
    #: Nigeria Identity: BVN and NIN workflows (number lookup, liveness, face match).
    didit_workflow_id_ng_bvn: str = ""
    didit_workflow_id_ng_nin: str = ""
    #: International ID: passport and driver's licence scan, liveness, face match. Every country.
    didit_workflow_id_international: str = ""
    #: Send the typed BVN/NIN to Didit as the number it should find. Only for workflows with
    #: Nigeria's database validation: a document-scan workflow compares it with the number on the
    #: scanned document instead, and holds every mismatch for review (a BVN is on no document).
    didit_send_id_number: bool = False
    #: Hold a verification for review when its ID number is already verified on another account.
    #: Unset: only in production (sandbox test numbers are shared by every test account).
    kyc_block_duplicate_identity: bool | None = None
    kyc_return_url: str = "http://localhost:5173/onboarding/kyc/return"
    identity_hmac_key: str = "development-identity-hmac-key-change-me"
    kyc_max_sessions_per_day: int = 3
    # internal: PaySplit issues the account number itself and keeps the balance in its ledger; no
    # payment gateway is called. fake: tests only. paystack: Paystack dedicated virtual accounts.
    payments_provider: Literal["internal", "fake", "paystack", "flutterwave"] = "paystack"
    paystack_secret_key: str = ""
    paystack_webhook_secret: str = Field(
        default="", validation_alias="PAYSTACK_WEBHOOK_SIGNING_SECRET"
    )
    paystack_mode: Literal["test", "live"] = "test"
    paystack_base_url: str = "https://api.paystack.co"
    paystack_preferred_bank: str = "test-bank"
    paystack_webhook_ip_allowlist: str = ""
    paystack_timeout_seconds: float = 15.0
    salary_early_window_days: int = 10
    #: A salary account still being opened after this long fails, so the customer can retry.
    salary_account_pending_timeout_hours: int = 24
    wallet_to_salary_enabled: bool = True
    wallet_custody: Literal["ledger"] = "ledger"
    max_wallets_per_user: int = 20
    max_beneficiaries_per_user: int = 50
    statement_max_days: int = 366
    statement_max_lines: int = 5000
    history_page_max: int = 100
    dashboard_recent_transactions: int = 5
    dashboard_recent_splits: int = 3
    receipt_issuer_name: str = "PaySplit"
    receipt_support_email: str = "support@example.com"
    notification_channels: str = "email"
    email_reply_to: str = ""
    app_base_url: str = "http://localhost:5173"
    unsubscribe_token_secret: str = "development-unsubscribe-secret-change-me"
    notification_max_attempts: int = 5
    step_up_ttl_seconds: int = 300
    email_change_code_ttl_minutes: int = 15
    record_retention_years: int = 5
    support_email: str = "support@example.com"
    trusted_hosts: str = ""
    max_request_bytes: int = 1_048_576
    max_webhook_bytes: int = 262_144
    admin_jwt_secret: str = "development-admin-jwt-secret-change-me"
    admin_access_ttl_seconds: int = 600
    admin_session_idle_minutes: int = 30
    admin_session_max_hours: int = 12
    admin_lockout_threshold: int = 5
    admin_lockout_minutes: int = 15
    admin_ip_allowlist: str = ""
    # FR-29 to FR-33.
    admin_step_up_ttl_seconds: int = 300
    admin_reset_ttl_minutes: int = 30
    admin_invite_ttl_hours: int = 72
    # The first admin's sign-in, from the environment. On the first sign-in with this email (and
    # only if no admin has it yet) an active admin is created with this password; two-step
    # verification is then set up on that sign-in. Later password changes are not overwritten.
    admin_bootstrap_email: str = ""
    admin_bootstrap_password: str = ""
    admin_bootstrap_first_name: str = "PaySplit"
    admin_bootstrap_last_name: str = "Admin"
    admin_bootstrap_role: Literal["admin", "support"] = "admin"
    # Test salary pay-ins: allowed only while payments run in test mode (never with live money).
    payins_enabled: bool = True
    payin_min_minor: int = 100_00
    payin_max_minor: int = 5_000_000_00
    payin_expiry_hours: int = 24
    payin_check_interval_seconds: int = 30
    paystack_demo_bank_url: str = "https://demobank.paystackintegrations.com"
    max_split_rules_per_user: int = 20
    # GET /system/status (FR-28). "delayed" forces the banner on, "ok" forces it off; empty means
    # decide from stuck transfers. The message is shown to users and must never name a provider.
    payouts_status_override: str = ""
    payouts_status_message: str = ""
    payouts_delay_after_minutes: int = 30
    payouts_delay_min_stuck: int = 3
    # Bank payouts to beneficiaries. "ledger" (default): a split books each beneficiary transfer as
    # successful (out of the salary account) and sends nothing to a bank. "provider": they are
    # paid with the payments provider's transfers (app/modules/payouts), pending until confirmed;
    # run app.jobs.retry_pending_transfers on a schedule alongside it.
    payouts_mode: Literal["ledger", "provider"] = "ledger"
    # A payout the provider has no record of is returned to the salary account after this long.
    payouts_give_up_hours: int = 24
    # Demo account for practice and demos (off by default; see app/modules/demo). Signing in with
    # this email and password creates it; its email code is always 000000, its ID check is
    # approved at once, its salary account opens at once, and it can pay itself a test salary.
    # Nothing is ever emailed to it. Refused while real money can move (see the validator).
    demo_account_enabled: bool = False
    demo_account_email: str = "test@gmail.com"
    demo_account_password: str = "test"
    run_now_preview_ttl_seconds: int = 600
    beneficiary_lookup_token_ttl_seconds: int = 600
    beneficiary_enc_keys: dict[str, str] = Field(
        default_factory=lambda: {"default": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="},
        validation_alias="BENEFICIARY_ENC_KEYS",
    )
    beneficiary_enc_active_key_id: str = "default"
    beneficiary_hmac_key: str = "development-beneficiary-hmac-key-change-me"
    financial_limits: dict[str, dict[str, dict[str, int]]] = Field(
        default_factory=dict, validation_alias="LIMITS"
    )

    @model_validator(mode="after")
    def cross_site_cookies_need_https(self) -> "Settings":
        # Browsers drop SameSite=None cookies that aren't Secure, so fail at startup instead.
        if self.cookie_samesite == "none" and not self.cookie_secure:
            raise ValueError("COOKIE_SAMESITE=none requires COOKIE_SECURE=true")
        return self

    @model_validator(mode="after")
    def require_real_secrets(self) -> "Settings":
        """Outside development, refuse to start on default or short signing secrets."""
        if self.environment.lower() in DEVELOPMENT_ENVIRONMENTS:
            return self
        problems = [
            f"{name} must be set to a random value of at least {MIN_SECRET_LENGTH} characters"
            for name, value, default in (
                ("JWT_SECRET", self.jwt_secret, DEFAULT_JWT_SECRET),
                ("TOKEN_HMAC_SECRET", self.token_hmac_secret, DEFAULT_TOKEN_HMAC_SECRET),
                *(
                    (field.upper(), getattr(self, field), type(self).model_fields[field].default)
                    for field in GUARDED_SECRETS
                ),
            )
            if value == default or len(value) < MIN_SECRET_LENGTH
        ]
        keys = self.beneficiary_enc_keys
        if not keys or ZERO_ENCRYPTION_KEY.rstrip("=") in {k.rstrip("=") for k in keys.values()}:
            problems.append("BENEFICIARY_ENC_KEYS must hold your own 32-byte key, not the zero key")
        elif not all(_is_32_byte_key(key) for key in keys.values()):
            problems.append("Every BENEFICIARY_ENC_KEYS value must be a base64 32-byte key")
        if self.beneficiary_enc_active_key_id not in self.beneficiary_enc_keys:
            problems.append("BENEFICIARY_ENC_ACTIVE_KEY_ID must name a key in BENEFICIARY_ENC_KEYS")
        if problems:
            raise ValueError(
                f"Unsafe secrets for ENVIRONMENT={self.environment}: " + "; ".join(problems)
            )
        return self

    @model_validator(mode="after")
    def refuse_fake_kyc_in_production(self) -> "Settings":
        if self.environment.lower() == "production" and self.kyc_provider == "fake":
            raise ValueError("KYC_PROVIDER=fake is not allowed in production")
        return self

    @model_validator(mode="after")
    def require_financial_limits_in_production(self) -> "Settings":
        if self.environment.lower() == "production" and "NG" not in self.financial_limits:
            raise ValueError(
                "LIMITS must define transaction limits for enabled countries in production"
            )
        return self

    @model_validator(mode="after")
    def refuse_fake_payments_in_production(self) -> "Settings":
        if self.environment.lower() == "production" and self.payments_provider == "fake":
            raise ValueError("PAYMENTS_PROVIDER=fake is not allowed in production")
        return self

    @model_validator(mode="after")
    def validate_paystack_mode(self) -> "Settings":
        # Keep a keyless local/test checkout usable; deployments with a configured provider are
        # still validated strictly below. The shipped .env.example selects Paystack explicitly.
        if (
            self.payments_provider == "paystack"
            and not self.paystack_secret_key
            and self.environment.lower() in DEVELOPMENT_ENVIRONMENTS
        ):
            self.payments_provider = "fake"
            return self
        if self.payments_provider == "paystack" and self.paystack_mode == "test":
            if not self.paystack_secret_key.startswith("sk_test_"):
                raise ValueError(
                    "PAYSTACK_MODE=test requires a PAYSTACK_SECRET_KEY beginning sk_test_"
                )
            if self.paystack_preferred_bank != "test-bank":
                raise ValueError("PAYSTACK_MODE=test requires PAYSTACK_PREFERRED_BANK=test-bank")
        if self.payments_provider == "paystack" and self.paystack_mode == "live":
            # Live accounts ask each customer for their BVN and bank account (see the Paystack
            # adapter's LIVE_PROVISIONING_FIELDS); here only the keys and bank are checked.
            if not self.paystack_secret_key.startswith("sk_live_"):
                raise ValueError(
                    "PAYSTACK_MODE=live requires a PAYSTACK_SECRET_KEY beginning sk_live_"
                )
            if self.paystack_preferred_bank in {"", "test-bank"}:
                raise ValueError(
                    "PAYSTACK_MODE=live requires PAYSTACK_PREFERRED_BANK set to a live bank, "
                    "e.g. wema-bank or titan-paystack"
                )
        return self

    @model_validator(mode="after")
    def keep_demo_account_away_from_real_money(self) -> "Settings":
        if not self.demo_account_enabled:
            return self
        if self.payments_provider == "paystack" and self.paystack_mode == "live":
            raise ValueError("DEMO_ACCOUNT_ENABLED is not allowed with PAYSTACK_MODE=live")
        if self.payouts_mode == "provider":
            raise ValueError("DEMO_ACCOUNT_ENABLED is not allowed with PAYOUTS_MODE=provider")
        return self

    @model_validator(mode="after")
    def validate_payouts_mode(self) -> "Settings":
        if (
            self.payouts_mode == "provider"
            and self.payments_provider != "paystack"
            and self.environment.lower() not in DEVELOPMENT_ENVIRONMENTS
        ):
            raise ValueError("PAYOUTS_MODE=provider requires PAYMENTS_PROVIDER=paystack")
        return self

    @property
    def cors_origins(self) -> list[str]:
        """FRONTEND_ORIGIN split into exact origins (no trailing slash, no wildcards)."""
        return [
            origin.strip().rstrip("/")
            for origin in self.frontend_origin.split(",")
            if origin.strip()
        ]

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        # Startup errors name the problem but never echo values: they'd put secrets in deploy logs.
        hide_input_in_errors=True,
    )


#: The last settings built, and what they were built from (the environment and the .env file).
_cached: tuple[object, Settings] | None = None


def _source_key() -> object:
    """Changes whenever an environment variable or the .env file changes."""
    try:
        mtime = os.stat(BACKEND_DIR / ".env").st_mtime_ns
    except OSError:
        mtime = None
    return (hash(frozenset(os.environ.items())), mtime)


def get_settings() -> Settings:
    """The settings, built once and reused (building them reads and validates the .env file,
    about 10 ms, and this is called many times per request). Rebuilt when the environment or the
    .env file changes, so a changed variable is always seen."""
    global _cached
    key = _source_key()
    if _cached is not None and _cached[0] == key:
        return _cached[1]
    settings = _build_settings()
    _cached = (key, settings)
    return settings


def _build_settings() -> Settings:
    try:
        return Settings()
    except ValidationError as error:
        if any(issue["loc"] == ("DATABASE_URL",) for issue in error.errors()):
            raise RuntimeError(
                f"DATABASE_URL is required. Set it in {BACKEND_DIR / '.env'} "
                "or the process environment."
            ) from error
        raise
