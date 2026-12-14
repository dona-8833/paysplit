import base64
import hashlib
import hmac
import json
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.modules.transactions.models import Transaction
from app.modules.transactions.schemas import DIRECTIONS, Direction, TransactionListItem

LAGOS = ZoneInfo("Africa/Lagos")
LABELS = {
    "salary_credit": "Salary received",
    "wallet_allocation": "Wallet allocation",
    "beneficiary_transfer": "Beneficiary transfer",
    "wallet_to_salary": "Transfer to salary",
    "transfer_reversal": "Transfer reversal",
    "fee": "Fee",
    "refund": "Refund",
}


def reference(transaction_id: UUID) -> str:
    return f"PS-TXN-{transaction_id.hex[:12].upper()}"


_LAST_CREATED = "transactions_last_created_at"


def _created_at(session: Session) -> datetime:
    """The moment a transaction is recorded. Not the database's now(), which is the same for every
    row in one database transaction: a salary credit and the splits it set off would tie and list
    in random order. Strictly increasing within a session, so they list in the order they happened.
    """
    moment = datetime.now(UTC)
    last = session.info.get(_LAST_CREATED)
    if isinstance(last, datetime) and moment <= last:
        moment = last + timedelta(microseconds=1)
    session.info[_LAST_CREATED] = moment
    return moment


def new_transaction(session: Session, **values: object) -> Transaction:
    values.setdefault("created_at", _created_at(session))
    row = Transaction(reference="pending", **values)  # type: ignore[arg-type]
    session.add(row)
    session.flush()
    row.reference = reference(row.id)
    return row


#: Salary credits from an admin's test pay-in (FR-32) carry this source type and label.
TEST_PAYIN_SOURCE = "admin_test_payin"
TEST_PAYIN_LABEL = "Test salary pay-in"


def type_label(row: Transaction) -> str:
    if row.type == "salary_credit" and row.source_type == TEST_PAYIN_SOURCE:
        return TEST_PAYIN_LABEL
    return LABELS.get(row.type, row.type)


def receipt_available(row: Transaction) -> bool:
    return row.status == "successful" and row.type in {
        "salary_credit",
        "wallet_allocation",
        "beneficiary_transfer",
        "wallet_to_salary",
        "transfer_reversal",
    }


def direction(value: str) -> Direction:
    """The stored direction as its type; the table's check constraint allows only these."""
    for known in DIRECTIONS:
        if value == known:
            return known
    raise ValueError(f"Unknown transaction direction: {value!r}")


def item(row: Transaction) -> TransactionListItem:
    uncertain = False
    display = "retrying" if uncertain else row.status
    return TransactionListItem(
        id=row.id,
        reference=row.reference,
        type=row.type,
        type_label=type_label(row),
        direction=direction(row.direction),
        description=row.description,
        category=row.destination_category,
        source_label=row.source_label,
        destination_label=row.destination_label,
        amount_minor=row.amount_minor,
        fee_minor=row.fee_minor,
        currency=row.currency,
        status=row.status,
        display_status=display,
        status_label=display.title(),
        is_uncertain=uncertain,
        created_at=row.created_at,
        completed_at=row.completed_at,
        receipt_available=receipt_available(row),
        is_test=row.is_test,
    )


def encode_cursor(created_at: datetime, row_id: UUID, filters: str) -> str:
    payload = json.dumps(
        {"at": created_at.isoformat(), "id": str(row_id), "f": filters}, separators=(",", ":")
    ).encode()
    secret = get_settings().token_hmac_secret.encode()
    sig = hmac.new(secret, payload, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(payload + b"." + sig).decode().rstrip("=")


def decode_cursor(cursor: str, filters: str) -> tuple[datetime, UUID]:
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        payload, sig = raw.rsplit(b".", 1)
        if not hmac.compare_digest(
            hmac.new(get_settings().token_hmac_secret.encode(), payload, hashlib.sha256).digest(),
            sig,
        ):
            raise ValueError
        data = json.loads(payload)
        if data["f"] != filters:
            raise AppError("CURSOR_MISMATCH", "This cursor belongs to different filters.", 422)
        return datetime.fromisoformat(data["at"]), UUID(data["id"])
    except AppError:
        raise
    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        raise AppError("INVALID_CURSOR", "The page cursor is not valid.", 422) from exc


def bounds(start: date | None, end: date | None) -> tuple[datetime | None, datetime | None]:
    return (
        datetime.combine(start, time.min, LAGOS).astimezone(ZoneInfo("UTC")) if start else None,
        datetime.combine(end + timedelta(days=1), time.min, LAGOS).astimezone(ZoneInfo("UTC"))
        if end
        else None,
    )


def list_transactions(
    session: Session,
    user_id: UUID,
    *,
    types: list[str],
    statuses: list[str],
    wallet_id: UUID | None,
    beneficiary_id: UUID | None,
    start: date | None,
    end: date | None,
    query: str | None,
    cursor: str | None,
    limit: int,
    page: int | None = None,
) -> tuple[list[TransactionListItem], str | None, int]:
    """
    Newest first. Continue with `cursor` ("Load more"), or jump to a numbered `page`. Also
    returns how many transactions match the filters, for "Showing 10 of 2,045".
    """
    q = select(Transaction).where(Transaction.user_id == user_id)
    if types:
        q = q.where(Transaction.type.in_(types))
    if statuses:
        q = q.where(Transaction.status.in_(statuses))
    if wallet_id:
        q = q.where(
            or_(Transaction.source_id == wallet_id, Transaction.destination_id == wallet_id)
        )
    if beneficiary_id:
        q = q.where(
            or_(
                Transaction.destination_id == beneficiary_id,
                Transaction.related_transaction_id.in_(
                    select(Transaction.id).where(Transaction.source_id == beneficiary_id)
                ),
            )
        )
    lo, hi = bounds(start, end)
    if lo:
        q = q.where(Transaction.created_at >= lo)
    if hi:
        q = q.where(Transaction.created_at < hi)
    if query:
        escaped = query.replace("%", "\\%").replace("_", "\\_")
        q = q.where(
            or_(
                Transaction.reference.ilike(f"{escaped}%"),
                Transaction.description.ilike(f"%{escaped}%"),
            )
        )
    filt = json.dumps(
        [types, statuses, str(wallet_id), str(beneficiary_id), str(start), str(end), query],
        separators=(",", ":"),
    )
    total = int(session.scalar(select(func.count()).select_from(q.subquery())) or 0)
    if cursor:
        at, row_id = decode_cursor(cursor, filt)
        q = q.where(
            or_(
                Transaction.created_at < at,
                (Transaction.created_at == at) & (Transaction.id < row_id),
            )
        )
    ordered = q.order_by(Transaction.created_at.desc(), Transaction.id.desc())
    if page is not None:
        ordered = ordered.offset((page - 1) * limit)
    rows = session.scalars(ordered.limit(limit + 1)).all()
    more = len(rows) > limit
    rows = rows[:limit]
    next_cursor = encode_cursor(rows[-1].created_at, rows[-1].id, filt) if more and rows else None
    return [item(row) for row in rows], next_cursor, total
