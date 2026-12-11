from uuid import uuid4

from app.integrations.payments.base import DedicatedAccount


class FakePaymentsProvider:
    def capabilities(self) -> dict[str, object]:
        return {"supports_dedicated_accounts": True, "provisioning_fields": []}

    async def create_customer(
        self, user_ref: str, first_name: str, last_name: str, email: str, phone_e164: str
    ) -> str:
        return f"fake-customer-{user_ref}"

    async def create_dedicated_account(
        self, customer_ref: str, provisioning_fields: dict[str, str]
    ) -> DedicatedAccount:
        return DedicatedAccount(
            "active",
            str(uuid4()),
            f"99{str(uuid4().int)[-8:]}",
            "PaySplit Salary",
            "PaySplit Bank",
            "000",
        )

    async def get_dedicated_account(
        self, customer_ref: str | None = None, account_ref: str | None = None
    ) -> DedicatedAccount:
        return await self.create_dedicated_account(customer_ref or account_ref or "unknown", {})

    def verify_signature(self, headers: dict[str, str], raw_body: bytes) -> bool:
        return True

    async def list_banks(self) -> list[dict[str, str]]:
        return [dict(bank) for bank in FAKE_BANKS]

    async def resolve_account(self, bank_code: str, account_number: str) -> dict[str, str]:
        """Test data: 0000000000 doesn't exist; bank 999 can't confirm names; others resolve."""
        if bank_code not in {bank["code"] for bank in FAKE_BANKS}:
            raise BankUnsupported()
        if bank_code == NO_NAME_CHECK_BANK:
            raise LookupUnsupported()
        if account_number == "0000000000":
            raise AccountNotFound()
        return {"account_name": "Test Account"}

    async def create_recipient(
        self, bank_code: str, account_number: str, account_name: str
    ) -> str:
        return f"fake-recipient-{bank_code}-{account_number[-4:]}"

    async def initiate_transfer(
        self, amount_minor: int, recipient_ref: str, reference: str, reason: str
    ) -> dict[str, object]:
        return {"status": "success", "reference": reference, "recipient": recipient_ref}

    async def verify_transfer(self, reference: str) -> dict[str, object]:
        return {"status": "success", "reference": reference}


NO_NAME_CHECK_BANK = "999"
FAKE_BANKS = (
    {"code": "044", "name": "Access Bank"},
    {"code": "058", "name": "GTBank"},
    {"code": "057", "name": "Zenith Bank"},
    {"code": "000", "name": "PaySplit Bank"},
    {"code": NO_NAME_CHECK_BANK, "name": "Test MFB (no name check)"},
)


class BankUnsupported(Exception):
    pass


class AccountNotFound(Exception):
    pass


class LookupUnsupported(Exception):
    pass
