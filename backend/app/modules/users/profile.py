import phonenumbers
from phonenumbers import NumberParseException

from app.core.exceptions import AppError
from app.modules.kyc.jurisdictions import enabled_jurisdiction


def normalize_profile(country_code: str, phone: str) -> str:
    country = country_code.strip().upper()
    jurisdiction = enabled_jurisdiction(country)
    if jurisdiction is None:
        raise AppError(
            "VALIDATION_ERROR",
            "Unsupported country.",
            422,
            {"country_code": "Unsupported country."},
        )
    try:
        parsed = phonenumbers.parse(phone.strip(), jurisdiction.phone_region)
    except NumberParseException:
        raise AppError(
            "VALIDATION_ERROR",
            "Invalid phone number.",
            422,
            {"phone": "Enter a valid phone number."},
        ) from None
    if (
        not phonenumbers.is_valid_number(parsed)
        or phonenumbers.region_code_for_number(parsed) != jurisdiction.phone_region
    ):
        raise AppError(
            "VALIDATION_ERROR",
            "Invalid phone number.",
            422,
            {"phone": "Enter a valid phone number for the selected country."},
        )
    return phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
