from dataclasses import dataclass
from typing import Protocol


class ProviderError(Exception):
    pass


class ProviderTimeout(ProviderError):
    pass


@dataclass(frozen=True)
class DedicatedAccount:
    status: str
    account_ref: str | None = None
    account_number: str | None = None
    account_name: str | None = None
    bank_name: str | None = None
    bank_code: str | None = None
    provider_bank_slug: str | None = None


class PaymentsProvider(Protocol):
    def capabilities(self) -> dict[str, object]: ...
    async def create_customer(
        self, user_ref: str, first_name: str, last_name: str, email: str, phone_e164: str
    ) -> str: ...
    async def create_dedicated_account(
        self, customer_ref: str, provisioning_fields: dict[str, str]
    ) -> DedicatedAccount: ...
    async def get_dedicated_account(
        self, customer_ref: str | None = None, account_ref: str | None = None
    ) -> DedicatedAccount: ...
    def verify_signature(self, headers: dict[str, str], raw_body: bytes) -> bool: ...
    async def list_banks(self) -> list[dict[str, str]]: ...
    async def resolve_account(self, bank_code: str, account_number: str) -> dict[str, str]: ...
