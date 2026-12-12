from dataclasses import dataclass
from typing import Literal

from app.core.config import Settings, get_settings

#: "nigeria": Nigeria Identity (BVN, NIN). "international": International ID (passport, licence).
Region = Literal["nigeria", "international"]


@dataclass(frozen=True)
class VerificationMethod:
    key: str
    label: str
    description: str
    workflow_setting: str
    region: Region


@dataclass(frozen=True)
class Jurisdiction:
    country_code: str
    name: str
    dial_code: str
    enabled: bool
    phone_region: str
    methods: tuple[VerificationMethod, ...]
    provider: str


#: Countries people can choose in Profile Basics: ISO code, name, dial code. Nigeria first.
COUNTRIES: tuple[tuple[str, str, str], ...] = (
    ("NG", "Nigeria", "+234"),
    ("GH", "Ghana", "+233"),
    ("KE", "Kenya", "+254"),
    ("ZA", "South Africa", "+27"),
    ("UG", "Uganda", "+256"),
    ("TZ", "Tanzania", "+255"),
    ("RW", "Rwanda", "+250"),
    ("CM", "Cameroon", "+237"),
    ("SN", "Senegal", "+221"),
    ("CI", "Côte d'Ivoire", "+225"),
    ("BJ", "Benin", "+229"),
    ("TG", "Togo", "+228"),
    ("EG", "Egypt", "+20"),
    ("MA", "Morocco", "+212"),
    ("AE", "United Arab Emirates", "+971"),
    ("GB", "United Kingdom", "+44"),
    ("IE", "Ireland", "+353"),
    ("DE", "Germany", "+49"),
    ("FR", "France", "+33"),
    ("NL", "Netherlands", "+31"),
    ("US", "United States", "+1"),
    ("CA", "Canada", "+1"),
    ("IN", "India", "+91"),
)


def _any_nigeria_workflow(settings: Settings) -> str:
    """The fallback for a method without its own workflow: whichever Nigeria setting is set, as
    before the region choice existed (DIDIT_WORKFLOW_ID_NG, else the BVN, else the NIN one)."""
    return (
        settings.didit_workflow_id_ng
        or settings.didit_workflow_id_ng_bvn
        or settings.didit_workflow_id_ng_nin
    )


def _nigeria_methods(settings: Settings) -> tuple[VerificationMethod, ...]:
    fallback = _any_nigeria_workflow(settings)
    return (
        VerificationMethod(
            "bvn",
            "Bank Verification Number (BVN)",
            "Verify with your 11-digit BVN.",
            settings.didit_workflow_id_ng_bvn or fallback,
            "nigeria",
        ),
        VerificationMethod(
            "nin",
            "National ID (NIN)",
            "Verify with your 11-digit National Identification Number.",
            settings.didit_workflow_id_ng_nin or fallback,
            "nigeria",
        ),
    )


def _international_methods(settings: Settings) -> tuple[VerificationMethod, ...]:
    workflow = settings.didit_workflow_id_international or _any_nigeria_workflow(settings)
    return (
        VerificationMethod(
            "passport",
            "Passport",
            "Scan the photo page of your passport.",
            workflow,
            "international",
        ),
        VerificationMethod(
            "drivers_license",
            "Driver's License",
            "Scan the front and back of your driver's licence.",
            workflow,
            "international",
        ),
    )


def jurisdictions() -> tuple[Jurisdiction, ...]:
    settings = get_settings()
    international = _international_methods(settings)
    return tuple(
        Jurisdiction(
            code,
            name,
            dial,
            True,
            code,
            (_nigeria_methods(settings) + international) if code == "NG" else international,
            settings.kyc_provider,
        )
        for code, name, dial in COUNTRIES
    )


def enabled_jurisdiction(country_code: str) -> Jurisdiction | None:
    return next(
        (item for item in jurisdictions() if item.country_code == country_code and item.enabled),
        None,
    )


def validate_workflows() -> None:
    settings = get_settings()
    if settings.kyc_provider == "didit":
        missing = sorted(
            {
                method.key
                for country in jurisdictions()
                if country.enabled
                for method in country.methods
                if not method.workflow_setting
            }
        )
        if missing:
            raise RuntimeError(
                f"Missing workflow settings for enabled KYC methods: {', '.join(missing)}"
            )
