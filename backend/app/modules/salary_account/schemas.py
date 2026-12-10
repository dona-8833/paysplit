from datetime import datetime

from pydantic import BaseModel

from app.modules.users.schemas import SalaryScheduleOut


class SalaryAccountRequest(BaseModel):
    fields: dict[str, str] = {}


class NextActionOut(BaseModel):
    code: str
    message: str | None


class SalaryAccountOut(BaseModel):
    status: str
    account_name: str | None
    account_number: str | None
    bank_name: str | None
    required_fields: list[dict[str, object]]
    next_action: NextActionOut | None
    requested_at: datetime | None
    provisioned_at: datetime | None
    share_text: str | None
    schedule: SalaryScheduleOut
    is_test: bool = False
    #: Money in the salary account, in kobo, from the ledger. None until the account is active.
    balance_minor: int | None = None
