"""Beneficiary and bank routes (FR-12, FR-13)."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_capability
from app.core.config import get_settings
from app.core.crypto import decrypt, encrypt
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.integrations.payments.base import ProviderError
from app.integrations.payments.fake import (
    AccountNotFound,
    BankUnsupported,
    FakePaymentsProvider,
    LookupUnsupported,
)
from app.modules.audit.service import record
from app.modules.beneficiaries import lookup
from app.modules.beneficiaries.models import Beneficiary
from app.modules.beneficiaries.schemas import (
    AccountNumberOut,
    BankOut,
    BeneficiaryChange,
    BeneficiaryCreate,
    BeneficiaryOut,
    BeneficiarySummaryOut,
    BeneficiaryUpdate,
    ResolveOut,
    ResolveRequest,
)
from app.modules.split_rules.service import delete_rules_for, linked_rule_for
from app.modules.transactions.models import Transaction
from app.modules.users.eligibility import Action
from app.modules.users.models import User

router = APIRouter(prefix="/beneficiaries", tags=["beneficiaries"])
banks_router = APIRouter(tags=["beneficiaries"])
provider = FakePaymentsProvider()
owner = require_capability(Action.manage_beneficiaries)

ACCOUNT_NOT_FOUND = "We couldn't find this account. Check the number and the bank."
BANK_UNSUPPORTED = "We can't send money to this bank yet. Choose another bank."


def _now() -> datetime:
    return datetime.now(UTC)


def _summary(session: Session, row: Beneficiary) -> dict[str, object]:
    return {
        "id": row.id,
        "name": row.name,
        "category": row.category,
        "bank_name": row.bank_name,
        "account_number_masked": f"******{row.account_last4}",
        "account_name": row.account_name,
        "verified": row.name_verified_at is not None,
        "linked_rule": linked_rule_for(session, "beneficiary", row.id),
    }


def _detail(
    session: Session, row: Beneficiary, change: BeneficiaryChange | None = None
) -> BeneficiaryOut:
    return BeneficiaryOut(
        **_summary(session, row),  # type: ignore[arg-type]
        bank_code=row.bank_code,
        narration=row.narration,
        created_at=row.created_at,
        archived_at=row.archived_at,
        total_transferred_minor=_total_transferred(session, row),
        details=change,
    )


def _total_transferred(session: Session, row: Beneficiary) -> int:
    total = session.scalar(
        select(func.coalesce(func.sum(Transaction.amount_minor), 0)).where(
            Transaction.user_id == row.user_id,
            Transaction.type == "beneficiary_transfer",
            Transaction.destination_id == row.id,
            Transaction.status == "successful",
        )
    )
    return int(total or 0)


def _owned(session: Session, user: User, beneficiary_id: UUID) -> Beneficiary:
    row = session.scalar(
        select(Beneficiary).where(Beneficiary.id == beneficiary_id, Beneficiary.user_id == user.id)
    )
    if row is None:
        raise AppError("NOT_FOUND", "Beneficiary not found.", 404)
    return row


async def _bank_name(bank_code: str) -> str:
    try:
        banks = await provider.list_banks()
    except ProviderError:
        raise AppError(
            "PROVIDER_UNAVAILABLE", "Bank details are unavailable. Try again shortly.", 503
        ) from None
    for bank in banks:
        if bank["code"] == bank_code:
            return bank["name"]
    raise AppError(
        "BANK_UNSUPPORTED", BANK_UNSUPPORTED, 422, fields={"bank_code": BANK_UNSUPPORTED}
    )


async def _provider_name(bank_code: str, account_number: str) -> str | None:
    """The provider's account name; None when it can't check names for this bank."""
    try:
        return (await provider.resolve_account(bank_code, account_number))["account_name"]
    except LookupUnsupported:
        return None
    except BankUnsupported:
        raise AppError(
            "BANK_UNSUPPORTED", BANK_UNSUPPORTED, 422, fields={"bank_code": BANK_UNSUPPORTED}
        ) from None
    except AccountNotFound:
        raise AppError(
            "ACCOUNT_NOT_FOUND",
            ACCOUNT_NOT_FOUND,
            422,
            fields={"account_number": ACCOUNT_NOT_FOUND},
        ) from None
    except ProviderError:
        raise AppError(
            "PROVIDER_UNAVAILABLE", "We couldn't check the account name. Try again shortly.", 503
        ) from None


async def _confirmed_name(
    user: User, bank_code: str, account_number: str, token: str | None
) -> str | None:
    """
    The account name the user confirmed (from their signed lookup token). Without a token, only
    banks whose names can't be checked are accepted, as not verified.
    """
    if token:
        return lookup.verify(token, user.id, bank_code, account_number)
    if await _provider_name(bank_code, account_number) is not None:
        raise AppError(
            "LOOKUP_REQUIRED",
            "Confirm the account name before saving.",
            422,
            fields={"account_number": "Confirm the account name before saving."},
        )
    return None


def _duplicate(
    session: Session, user: User, bank_code: str, digest: str, except_id: UUID | None = None
) -> Beneficiary | None:
    query = select(Beneficiary).where(
        Beneficiary.user_id == user.id,
        Beneficiary.bank_code == bank_code,
        Beneficiary.account_number_hmac == digest,
        Beneficiary.archived_at.is_(None),
    )
    if except_id:
        query = query.where(Beneficiary.id != except_id)
    return session.scalar(query)


def _exists_error(existing: Beneficiary) -> AppError:
    return AppError(
        "BENEFICIARY_EXISTS",
        "You've already saved this account.",
        409,
        details={"existing_id": str(existing.id)},
    )


def _set_account(
    row: Beneficiary, bank_code: str, bank_name: str, number: str, name: str | None
) -> None:
    settings = get_settings()
    row.bank_code = bank_code
    row.bank_name = bank_name
    row.account_number_enc = encrypt(
        number, settings.beneficiary_enc_keys, settings.beneficiary_enc_active_key_id
    )
    row.account_number_hmac = lookup.account_digest(number)
    row.account_last4 = number[-4:]
    row.account_name = name
    row.name_verified_at = _now() if name else None


@banks_router.get("/banks", response_model=list[BankOut])
async def banks(user: User = Depends(owner)) -> list[BankOut]:
    try:
        return [BankOut(**bank) for bank in await provider.list_banks()]
    except ProviderError:
        raise AppError(
            "PROVIDER_UNAVAILABLE", "The bank list is unavailable. Try again shortly.", 503
        ) from None


@router.post("/resolve", response_model=ResolveOut)
async def resolve(data: ResolveRequest, user: User = Depends(owner)) -> ResolveOut:
    limiter.check(f"beneficiary-resolve:{user.id}", 30, 600)
    await _bank_name(data.bank_code)
    name = await _provider_name(data.bank_code, data.account_number)
    if name is None:
        return ResolveOut(account_name=None, lookup_supported=False)
    token, expires_at = lookup.issue(user.id, data.bank_code, data.account_number, name)
    return ResolveOut(account_name=name, lookup_token=token, expires_at=expires_at)


@router.post("", response_model=BeneficiaryOut, status_code=201)
async def create(
    data: BeneficiaryCreate, user: User = Depends(owner), session: Session = Depends(get_db)
) -> BeneficiaryOut:
    active = session.scalar(
        select(func.count())
        .select_from(Beneficiary)
        .where(Beneficiary.user_id == user.id, Beneficiary.archived_at.is_(None))
    )
    if (active or 0) >= get_settings().max_beneficiaries_per_user:
        raise AppError("BENEFICIARY_LIMIT_REACHED", "You've reached the beneficiary limit.", 409)
    bank_name = await _bank_name(data.bank_code)
    existing = _duplicate(session, user, data.bank_code, lookup.account_digest(data.account_number))
    if existing:
        raise _exists_error(existing)
    name = await _confirmed_name(user, data.bank_code, data.account_number, data.lookup_token)
    row = Beneficiary(
        user_id=user.id, name=data.name, category=data.category, narration=data.narration
    )
    _set_account(row, data.bank_code, bank_name, data.account_number, name)
    session.add(row)
    session.flush()
    record(session, "beneficiary.created", user.id, metadata={"beneficiary_id": str(row.id)})
    session.commit()
    return _detail(session, row)


@router.get("", response_model=list[BeneficiarySummaryOut])
def list_beneficiaries(
    user: User = Depends(owner), session: Session = Depends(get_db)
) -> list[BeneficiarySummaryOut]:
    rows = session.scalars(
        select(Beneficiary)
        .where(Beneficiary.user_id == user.id, Beneficiary.archived_at.is_(None))
        .order_by(Beneficiary.created_at)
    ).all()
    return [BeneficiarySummaryOut(**_summary(session, row)) for row in rows]  # type: ignore[arg-type]


@router.get("/{beneficiary_id}", response_model=BeneficiaryOut, response_model_exclude_none=False)
def get_beneficiary(
    beneficiary_id: UUID, user: User = Depends(owner), session: Session = Depends(get_db)
) -> BeneficiaryOut:
    return _detail(session, _owned(session, user, beneficiary_id))


@router.patch("/{beneficiary_id}", response_model=BeneficiaryOut)
async def update(
    beneficiary_id: UUID,
    data: BeneficiaryUpdate,
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> BeneficiaryOut:
    row = _owned(session, user, beneficiary_id)
    if row.archived_at is not None:
        raise AppError("BENEFICIARY_ARCHIVED", "This beneficiary has been removed.", 409)
    sent = data.model_fields_set
    account_changed = False

    if "bank_code" in sent or "account_number" in sent:
        settings = get_settings()
        bank_code = data.bank_code or row.bank_code
        number = data.account_number or decrypt(
            row.account_number_enc, settings.beneficiary_enc_keys
        )
        digest = lookup.account_digest(number)
        if bank_code != row.bank_code or digest != row.account_number_hmac:
            bank_name = await _bank_name(bank_code)
            existing = _duplicate(session, user, bank_code, digest, except_id=row.id)
            if existing:
                raise _exists_error(existing)
            name = await _confirmed_name(user, bank_code, number, data.lookup_token)
            _set_account(row, bank_code, bank_name, number, name)
            account_changed = True

    if "name" in sent:
        if not data.name:
            raise AppError("VALIDATION_ERROR", "Enter a name.", 422, fields={"name": "Required"})
        row.name = data.name
    if "category" in sent:
        if data.category is None:
            raise AppError(
                "VALIDATION_ERROR", "Choose a category.", 422, fields={"category": "Required"}
            )
        row.category = data.category
    if "narration" in sent:
        row.narration = data.narration

    rule_affected = account_changed and linked_rule_for(session, "beneficiary", row.id) is not None
    record(
        session,
        "beneficiary.updated",
        user.id,
        metadata={
            "beneficiary_id": str(row.id),
            "fields": sorted(sent - {"lookup_token"}),
            "account_changed": account_changed,
        },
    )
    session.commit()
    return _detail(session, row, BeneficiaryChange(rule_affected=rule_affected))


@router.delete("/{beneficiary_id}", status_code=204, response_class=Response)
def delete(
    beneficiary_id: UUID,
    delete_rule: bool = False,
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> Response:
    row = _owned(session, user, beneficiary_id)
    if row.archived_at is not None:
        return Response(status_code=204)
    rule = linked_rule_for(session, "beneficiary", row.id)
    if rule and not delete_rule:
        raise AppError(
            "BENEFICIARY_HAS_RULE",
            "This beneficiary has a split rule.",
            409,
            details={"rule_id": str(rule["id"])},
        )
    if rule:
        delete_rules_for(session, "beneficiary", row.id)
    row.archived_at = _now()
    record(session, "beneficiary.archived", user.id, metadata={"beneficiary_id": str(row.id)})
    session.commit()
    return Response(status_code=204)


@router.get("/{beneficiary_id}/account-number", response_model=AccountNumberOut)
def reveal_account_number(
    beneficiary_id: UUID,
    response: Response,
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> AccountNumberOut:
    limiter.check(f"beneficiary-reveal:{user.id}", 10, 3600)
    row = _owned(session, user, beneficiary_id)
    number = decrypt(row.account_number_enc, get_settings().beneficiary_enc_keys)
    record(
        session,
        "beneficiary.account_number_revealed",
        user.id,
        metadata={"beneficiary_id": str(row.id)},
    )
    session.commit()
    response.headers["Cache-Control"] = "no-store"
    return AccountNumberOut(account_number=number)

