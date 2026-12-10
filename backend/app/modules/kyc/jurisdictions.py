from dataclasses import dataclass

from app.core.config import get_settings


@dataclass(frozen=True)
class VerificationMethod:
    key: str
    label: str
    description: str
    workflow_setting: str


@dataclass(frozen=True)
class Jurisdiction:
    country_code: str
    name: str
    dial_code: str
    enabled: bool
    phone_region: str
    methods: tuple[VerificationMethod, ...]
    provider: str


def jurisdictions() -> tuple[Jurisdiction, ...]:
    settings = get_settings()
    return (
        Jurisdiction(
            "NG",
            "Nigeria",
            "+234",
            True,
            "NG",
            (
                VerificationMethod(
                    "document",
                    "Government ID",
                    "Scan your national ID card, international passport or driver's licence.",
                    settings.didit_workflow_id_ng
                    or settings.didit_workflow_id_ng_bvn
                    or settings.didit_workflow_id_ng_nin,
                ),
            ),
            settings.kyc_provider,
        ),
        Jurisdiction(
            "GH",
            "Ghana",
            "+233",
            False,
            "GH",
            (
                VerificationMethod(
                    "document", "Government ID", "Verify with a government document.", ""
                ),
            ),
            settings.kyc_provider,
        ),
    )


def enabled_jurisdiction(country_code: str) -> Jurisdiction | None:
    return next(
        (item for item in jurisdictions() if item.country_code == country_code and item.enabled),
        None,
    )


def validate_workflows() -> None:
    settings = get_settings()
    if settings.kyc_provider == "didit":
        missing = [
            method.key
            for country in jurisdictions()
            if country.enabled
            for method in country.methods
            if not method.workflow_setting
        ]
        if missing:
            raise RuntimeError(
                f"Missing workflow settings for enabled KYC methods: {', '.join(missing)}"
            )
