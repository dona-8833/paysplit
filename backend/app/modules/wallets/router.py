"""Wallet routes (FR-09 to FR-11): CRUD and moving money back to the salary account."""

from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_capability
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.db.session import get_db
from app.modules.audit.service import record
from app.modules.ledger.models import LedgerEntry, LedgerJournal
from app.modules.ledger.service import create_account, lock_accounts, post_journal
from app.modules.notifications import money as money_emails
from app.modules.salary_account import service as salary_service
from app.modules.split_rules.service import delete_rules_for, linked_rule_for
from app.modules.transactions.service import new_transaction
from app.modules.users.eligibility import Action
from app.modules.users.models import User
from app.modules.users.policy import assert_allowed
from app.modules.wallets import service
from app.modules.wallets.models import Wallet
from app.modules.wallets.schemas import (
    MoveQuoteOut,
    MoveResultOut,
    MoveTransactionOut,
    MoveWalletRequest,
    QuoteDestination,
    QuoteSource,
    WalletCreate,
    WalletOut,
    WalletSummaryOut,
    WalletUpdate,
)

router = APIRouter(prefix="/wallets", tags=["wallets"])
RESTRICTED_ROUTES = {"move_to_salary": Action.move_wallet_to_salary}

owner = require_capability(Action.manage_wallets)


def _name_taken(session: Session, user: User, name: str, except_id: UUID | None = None) -> bool:
    query = select(Wallet.id).where(
        Wallet.user_id == user.id,
        func.lower(Wallet.name) == name.lower(),
        Wallet.archived_at.is_(None),
    )
    if except_id:
        query = query.where(Wallet.id != except_id)
    return session.scalar(query) is not None


@router.get("", response_model=list[WalletSummaryOut])
def list_wallets(
    user: User = Depends(owner), session: Session = Depends(get_db)
) -> list[WalletSummaryOut]:
    rows = session.scalars(
        select(Wallet)
        .where(Wallet.user_id == user.id, Wallet.archived_at.is_(None))
        .order_by(Wallet.created_at)
    ).all()
    return [service.summary(session, row) for row in rows]


@router.post("", response_model=WalletOut, status_code=201)
def create_wallet(
    data: WalletCreate, user: User = Depends(owner), session: Session = Depends(get_db)
) -> WalletOut:
    active = session.scalar(
        select(func.count())
        .select_from(Wallet)
        .where(Wallet.user_id == user.id, Wallet.archived_at.is_(None))
    )
    if (active or 0) >= get_settings().max_wallets_per_user:
        raise AppError("WALLET_LIMIT_REACHED", "You've reached the wallet limit.", 409)
    if _name_taken(session, user, data.name):
        raise AppError(
            "WALLET_NAME_TAKEN",
            "You already have a wallet with this name.",
            409,
            fields={"name": "You already have a wallet with this name."},
        )
    wallet = Wallet(
        id=uuid4(),
        user_id=user.id,
        name=data.name,
        category=data.category,
        target_amount_minor=data.target_amount_minor,
        description=data.description,
        accent_color=data.accent_color,
    )
    account = create_account(session, f"wallet:{wallet.id}", "wallet", user.id, wallet.id)
    wallet.ledger_account_id = account.id
    session.add(wallet)
    record(session, "wallet.created", user.id, metadata={"wallet_id": str(wallet.id)})
    session.commit()
    return service.detail(session, user, wallet)


@router.get("/{wallet_id}", response_model=WalletOut)
def get_wallet(
    wallet_id: UUID, user: User = Depends(owner), session: Session = Depends(get_db)
) -> WalletOut:
    return service.detail(session, user, service.get_owned(session, user, wallet_id))


@router.patch("/{wallet_id}", response_model=WalletOut)
def update_wallet(
    wallet_id: UUID,
    data: WalletUpdate,
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> WalletOut:
    wallet = service.get_owned(session, user, wallet_id)
    if wallet.archived_at is not None:
        raise AppError("WALLET_ARCHIVED", "This wallet has been removed.", 409)
    sent = data.model_fields_set
    if "name" in sent:
        if data.name is None:
            raise AppError(
                "VALIDATION_ERROR", "A wallet needs a name.", 422, fields={"name": "Required"}
            )
        if _name_taken(session, user, data.name, except_id=wallet.id):
            raise AppError(
                "WALLET_NAME_TAKEN",
                "You already have a wallet with this name.",
                409,
                fields={"name": "You already have a wallet with this name."},
            )
        wallet.name = data.name
    if "category" in sent:
        if data.category is None:
            raise AppError(
                "VALIDATION_ERROR", "Choose a category.", 422, fields={"category": "Required"}
            )
        wallet.category = data.category
    if "target_amount_minor" in sent:
        wallet.target_amount_minor = data.target_amount_minor
    if "description" in sent:
        wallet.description = (data.description or "").strip() or None
    if "accent_color" in sent:
        wallet.accent_color = data.accent_color
    record(
        session,
        "wallet.updated",
        user.id,
        metadata={"wallet_id": str(wallet.id), "fields": sorted(sent)},
    )
    session.commit()
    return service.detail(session, user, wallet)


@router.delete("/{wallet_id}", status_code=204, response_class=Response)
def delete_wallet(
    wallet_id: UUID,
    delete_rule: bool = False,
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> Response:
    wallet = service.get_owned(session, user, wallet_id)
    if wallet.archived_at is not None:
        return Response(status_code=204)
    available = service.balance(session, wallet)
    if available != 0:
        raise AppError(
            "WALLET_NOT_EMPTY",
            "Move the balance to your salary account before removing this wallet.",
            409,
            details={"available_balance_minor": available, "pending_minor": 0},
        )
    rule = linked_rule_for(session, "wallet", wallet.id)
    if rule and not delete_rule:
        raise AppError(
            "WALLET_HAS_RULE",
            "This wallet has a split rule.",
            409,
            details={"rule_id": str(rule["id"])},
        )
    if rule:
        delete_rules_for(session, "wallet", wallet.id)
    wallet.archived_at = service.now()
    record(session, "wallet.archived", user.id, metadata={"wallet_id": str(wallet.id)})
    session.commit()
    return Response(status_code=204)


@router.get("/{wallet_id}/move-to-salary/quote", response_model=MoveQuoteOut)
def move_quote(
    wallet_id: UUID,
    amount_minor: int = Query(gt=0),
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> MoveQuoteOut:
    service.require_feature()
    wallet = service.get_owned(session, user, wallet_id)
    source = service.ledger_account(session, wallet)
    decision = service.check_move(session, user, wallet, amount_minor, source)
    account = service.salary_account(session, user)
    reason = (
        str((decision.details or {}).get("reason_code") or decision.code)
        if decision.code == "ACTION_RESTRICTED"
        else decision.code
    )
    return MoveQuoteOut(
        source=QuoteSource(wallet_id=wallet.id, name=wallet.name),
        destination=QuoteDestination(
            account_name=(account.account_name if account else None) or "",
            account_number_masked=service.mask(account.account_number if account else None),
            bank_name=(account.bank_name if account else None) or "",
        ),
        amount_minor=amount_minor,
        fee_minor=0,
        total_debit_minor=amount_minor,
        available_balance_minor=source.balance_minor,
        allowed=decision.allowed,
        reason_code=None if decision.allowed else reason,
    )


def _move_result(
    session: Session, journal: LedgerJournal, wallet_account_id: UUID, salary_account_id: UUID
) -> MoveResultOut:
    amount = session.scalar(
        select(LedgerEntry.amount_minor).where(
            LedgerEntry.journal_id == journal.id, LedgerEntry.account_id == wallet_account_id
        )
    )
    from app.modules.ledger.models import LedgerAccount

    wallet_account = session.get(LedgerAccount, wallet_account_id)
    salary_account = session.get(LedgerAccount, salary_account_id)
    return MoveResultOut(
        transaction=MoveTransactionOut(
            id=journal.id,
            reference=service.reference(journal.id),
            status="successful",
            amount_minor=int(amount or 0),
            created_at=journal.posted_at,
        ),
        wallet_balance_minor=wallet_account.balance_minor if wallet_account else 0,
        salary_balance_minor=salary_account.balance_minor if salary_account else 0,
    )


@router.post("/{wallet_id}/move-to-salary", response_model=MoveResultOut)
def move_to_salary(
    wallet_id: UUID,
    data: MoveWalletRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=128),
    user: User = Depends(owner),
    session: Session = Depends(get_db),
) -> MoveResultOut:
    service.require_feature()
    if not idempotency_key:
        raise AppError("IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header.", 400)
    wallet = service.get_owned(session, user, wallet_id)
    key = service.move_key(user, idempotency_key)

    # A retry of a move that already went through returns the same result, not a second move.
    replay = session.scalar(select(LedgerJournal).where(LedgerJournal.idempotency_key == key))
    if replay is not None:
        account = service.salary_account(session, user)
        result = _move_result(session, replay, wallet.ledger_account_id, account.ledger_account_id)  # type: ignore[union-attr,arg-type]
        if result.transaction.amount_minor != data.amount_minor:
            raise AppError(
                "IDEMPOTENCY_KEY_REUSED", "This key was used for a different amount.", 409
            )
        return result

    if wallet.archived_at is not None:
        raise AppError("WALLET_ARCHIVED", "This wallet has been removed.", 409)
    account = service.salary_account(session, user)
    active = account is not None and account.status == "active"
    # Salary ledger first, then the wallet: the split engine locks in the same order, so a move
    # and a split for the same customer wait for each other instead of deadlocking.
    destination = salary_service.ledger_for(session, account) if account and active else None
    if destination is not None:
        lock_accounts(session, [destination])
    source = service.ledger_account(session, wallet, lock=True)
    assert_allowed(service.check_move(session, user, wallet, data.amount_minor, source))
    if account is None or destination is None:
        raise AppError("ACTION_RESTRICTED", "Your salary account isn't active.", 403)
    journal = post_journal(
        session,
        service.MOVE_KIND,
        key,
        [(source, "D", data.amount_minor), (destination, "C", data.amount_minor)],
        description=f"Moved from {wallet.name} to salary account",
    )
    transaction = new_transaction(
        session,
        user_id=user.id,
        type="wallet_to_salary",
        status="successful",
        direction="internal",
        description=f"From {wallet.name} wallet to salary account",
        source_label=f"{wallet.name} wallet",
        destination_label="Salary account",
        source_type="wallet",
        source_id=wallet.id,
        destination_type="salary_account",
        destination_id=account.id,
        amount_minor=data.amount_minor,
        completed_at=journal.posted_at,
    )
    journal.transaction_id = transaction.id
    money_emails.wallet_moved(
        session,
        user,
        transaction.id,
        wallet.name,
        data.amount_minor,
        source.balance_minor,
        journal.posted_at,
    )
    record(
        session,
        "wallet.moved_to_salary",
        user.id,
        metadata={"wallet_id": str(wallet.id), "amount_minor": data.amount_minor},
    )
    session.commit()
    return _move_result(session, journal, source.id, destination.id)
