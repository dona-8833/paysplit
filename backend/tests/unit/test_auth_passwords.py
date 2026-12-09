import pytest
from pydantic import ValidationError

from app.core.security import hash_password, verify_password
from app.modules.auth.schemas import RegisterRequest


def register_payload(password: str, email: str = "ada@example.com") -> dict[str, str]:
    return {
        "first_name": "Ada",
        "last_name": "Lovelace",
        "email": email,
        "password": password,
        "confirm_password": password,
    }


@pytest.mark.parametrize(
    ("password", "email", "field"),
    [
        ("abc123xyz", "ada@example.com", "password"),
        ("a1" + "x" * 127, "ada@example.com", "password"),
        ("abcdefghij", "ada@example.com", "password"),
        ("1234567890", "ada@example.com", "password"),
        ("ADA1@example.com", "ADA1@example.com", "password"),
    ],
)
def test_registration_rejects_each_password_rule(password: str, email: str, field: str) -> None:
    with pytest.raises(ValidationError) as error:
        RegisterRequest(**register_payload(password, email))

    locations = {str(issue["loc"][-1]) for issue in error.value.errors() if issue["loc"]}
    custom_fields = {
        key for issue in error.value.errors() for key in issue.get("ctx", {}).get("fields", {})
    }
    assert field in locations or field in custom_fields


def test_registration_accepts_password_with_letter_and_number() -> None:
    assert RegisterRequest(**register_payload("analytical1")).password == "analytical1"
    maximum_length = "a1" + "x" * 126
    assert RegisterRequest(**register_payload(maximum_length)).password == maximum_length


def test_argon2id_hash_verifies_without_storing_plain_password() -> None:
    password = "analytical1"
    password_hash = hash_password(password)

    assert password_hash.startswith("$argon2id$")
    assert password_hash != password
    assert verify_password(password, password_hash)
    assert not verify_password("not-the-password", password_hash)
