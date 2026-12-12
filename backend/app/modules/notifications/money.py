"""Email updates when money moves: salary received, a split's summary and transfer receipts."""

from sqlalchemy.orm import Session

from app.modules.notifications.delivery import send_after_commit
from app.modules.notifications.service import notify
from app.modules.users.models import User


def naira(minor: int) -> str:
    whole, kobo = divmod(minor, 100)
    return f"₦{whole:,}" + (f".{kobo:02d}" if kobo else "")


def _queue(
    session: Session, user: User, type_key: str, event_key: str, context: dict[str, object]
) -> None:
    row = notify(session, user, type_key, event_key, context)
    if row is not None:
        send_after_commit(session, row.id)


def salary_received(
    session: Session, user: User, payment_id: object, amount_minor: int, sender: str | None
) -> None:
    context: dict[str, object] = {"amount": naira(amount_minor)}
    if sender:
        context["from"] = sender
    _queue(session, user, "salary_received", f"salary_received:{payment_id}", context)


def split_completed(
    session: Session,
    user: User,
    execution_id: object,
    moves: list[tuple[str, str, int]],
    remaining_minor: int,
) -> None:
    """`moves`: (destination type, destination name, amount) for each successful allocation."""
    if not moves:
        return
    lines = "; ".join(
        f"{name}{' wallet' if kind == 'wallet' else ''} {naira(amount)}"
        for kind, name, amount in moves
    )
    _queue(
        session,
        user,
        "split_summary",
        f"split_summary:{execution_id}",
        {
            "moved": naira(sum(amount for _, _, amount in moves)),
            "to": lines,
            "left_in_salary_account": naira(remaining_minor),
        },
    )


def transfer_receipt(
    session: Session, user: User, allocation_id: object, name: str, amount_minor: int
) -> None:
    _queue(
        session,
        user,
        "transfer_receipt",
        f"transfer_receipt:{allocation_id}",
        {"amount": naira(amount_minor), "to": name},
    )
