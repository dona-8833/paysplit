from datetime import date, datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_email_verified
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.modules.beneficiaries.models import Beneficiary
from app.modules.transactions import documents, trace
from app.modules.transactions.models import Transaction
from app.modules.transactions.schemas import (
    ReceiptData,
    TransactionDetail,
    TransactionPage,
    TransactionTrace,
)
from app.modules.transactions.service import LAGOS, item, list_transactions
from app.modules.users.models import User
from app.modules.wallets.models import Wallet

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.get("", response_model=TransactionPage)
def history(
    type: list[str] | None = Query(default=None),
    status: list[str] | None = Query(default=None),
    wallet_id: UUID | None = None,
    beneficiary_id: UUID | None = None,
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
    q: str | None = Query(default=None, min_length=2, max_length=64),
    cursor: str | None = None,
    page: int | None = Query(default=None, ge=1, le=100_000),
    limit: int = Query(default=20, ge=1),
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> TransactionPage:
    if page is not None and cursor:
        raise AppError(
            "VALIDATION_ERROR",
            "Use either a page number or a cursor.",
            422,
            fields={"page": "Not with cursor"},
        )
    if limit > get_settings().history_page_max:
        raise AppError(
            "VALIDATION_ERROR", "The page size is too large.", 422, fields={"limit": "Too large"}
        )
    if from_ and to and from_ > to:
        raise AppError(
            "VALIDATION_ERROR",
            "The date range is invalid.",
            422,
            fields={"from": "Must be before to"},
        )
    if (
        wallet_id
        and session.scalar(
            select(Wallet.id).where(Wallet.id == wallet_id, Wallet.user_id == user.id)
        )
        is None
    ):
        raise AppError("NOT_FOUND", "Wallet not found.", 404)
    if (
        beneficiary_id
        and session.scalar(
            select(Beneficiary.id).where(
                Beneficiary.id == beneficiary_id, Beneficiary.user_id == user.id
            )
        )
        is None
    ):
        raise AppError("NOT_FOUND", "Beneficiary not found.", 404)
    rows, next_cursor, total = list_transactions(
        session,
        user.id,
        types=type or [],
        statuses=status or [],
        wallet_id=wallet_id,
        beneficiary_id=beneficiary_id,
        start=from_,
        end=to,
        query=q.strip() if q else None,
        cursor=cursor,
        limit=limit,
        page=page,
    )
    return TransactionPage(items=rows, next_cursor=next_cursor, total=total)


STATEMENTS_PER_HOUR = 20


def _file(content: bytes, media_type: str, filename: str) -> Response:
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/statement")
def statement(
    account: str = Query(min_length=1, max_length=64),
    from_: date = Query(alias="from"),
    to: date = Query(),
    format: Literal["csv", "pdf"] = "pdf",
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> Response:
    """A statement of the salary account or one wallet, from the ledger (FR-23)."""
    documents.check_range(from_, to, datetime.now(LAGOS).date())
    limiter.check(f"statement:{user.id}", STATEMENTS_PER_HOUR, 3600)
    data = documents.build_statement(session, user, account, from_, to)
    name = f"paysplit-statement-{from_.isoformat()}-to-{to.isoformat()}.{format}"
    if format == "csv":
        return _file(documents.statement_csv(data), "text/csv; charset=utf-8", name)
    return _file(documents.statement_pdf(data), "application/pdf", name)


def _owned(session: Session, user: User, transaction_id: UUID) -> Transaction:
    row = session.scalar(
        select(Transaction).where(Transaction.id == transaction_id, Transaction.user_id == user.id)
    )
    if row is None:
        raise AppError("NOT_FOUND", "Transaction not found.", 404)
    return row


@router.get("/{transaction_id}/receipt", response_model=ReceiptData)
def receipt(
    transaction_id: UUID,
    response: Response,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> ReceiptData:
    response.headers["Cache-Control"] = "no-store"
    return documents.build_receipt(session, user, _owned(session, user, transaction_id))


@router.get("/{transaction_id}/receipt.pdf")
def receipt_pdf(
    transaction_id: UUID,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> Response:
    data = documents.build_receipt(session, user, _owned(session, user, transaction_id))
    return _file(
        documents.receipt_pdf(data), "application/pdf", f"paysplit-receipt-{data.reference}.pdf"
    )


@router.get("/{transaction_id}/trace", response_model=TransactionTrace)
def transaction_trace(
    transaction_id: UUID,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> TransactionTrace:
    """FR-27: salary payment, split, rule as it was, transfer attempts and ledger postings."""
    return trace.build(session, _owned(session, user, transaction_id))


@router.get("/{transaction_id}", response_model=TransactionDetail)
def detail(
    transaction_id: UUID,
    user: User = Depends(require_email_verified),
    session: Session = Depends(get_db),
) -> TransactionDetail:
    row = session.scalar(
        select(Transaction).where(Transaction.id == transaction_id, Transaction.user_id == user.id)
    )
    if row is None:
        raise AppError("NOT_FOUND", "Transaction not found.", 404)
    related = None
    if row.related_transaction_id:
        other = session.get(Transaction, row.related_transaction_id)
        if other:
            related = {
                "id": other.id,
                "reference": other.reference,
                "type": other.type,
                "status": other.status,
            }
    return TransactionDetail(
        **item(row).model_dump(),
        total_minor=row.amount_minor + row.fee_minor,
        provider_reference=row.provider_reference,
        related_transaction=related,
    )
