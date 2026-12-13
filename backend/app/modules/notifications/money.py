"""Email updates when money moves: salary received, a split's summary and transfer receipts.

Each email is a heading and labelled lines, kept as a list (`lines`) so they show in this order.
"""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.modules.notifications import inbox
from app.modules.notifications.service import notify
from app.modules.salary_account.service import TIMEZONES
from app.modules.users.models import User


def naira(minor: int) -> str:
    whole, kobo = divmod(minor, 100)
    return f"₦{whole:,}" + (f".{kobo:02d}" if kobo else "")


def when(user: User, moment: datetime) -> str:
    """'12 December 2026, 3:45 PM', in the customer's time zone."""
    aware = moment if moment.tzinfo is not None else moment.replace(tzinfo=UTC)
    local = aware.astimezone(ZoneInfo(TIMEZONES.get(user.country_code or "", "UTC")))
    hour = local.hour % 12 or 12
    return f"{local.day} {local:%B %Y}, {hour}:{local:%M %p}"


def _queue(
    session: Session,
    user: User,
    type_key: str,
    event_key: str,
    heading: str,
    lines: list[tuple[str, str]],
    app: tuple[str, str, str],
) -> None:
    """Email (sent after the commit) and in-app; `app` is the bell's title, message and link."""
    context: dict[str, object] = {"heading": heading, "lines": [list(line) for line in lines]}
    notify(session, user, type_key, event_key, context)  # sent after the commit
    title, message, link = app
    inbox.post(
        session,
        user,
        type_key,
        event_key,
        {**context, "title": title, "heading": message, "link": link},
    )


def salary_received(
    session: Session,
    user: User,
    payment_id: object,
    amount_minor: int,
    sender: str | None,
    at: datetime,
) -> None:
    lines = [("Amount", naira(amount_minor))]
    if sender:
        lines.append(("From", sender))
    lines.append(("Date", when(user, at)))
    _queue(
        session,
        user,
        "salary_received",
        f"salary_received:{payment_id}",
        f"Hi {user.first_name}, your salary has arrived in your PaySplit salary account.",
        lines,
        (
            "Salary received",
            f"{naira(amount_minor)}{f' from {sender}' if sender else ''} arrived in your "
            "salary account.",
            "/transactions",
        ),
    )


def split_completed(
    session: Session,
    user: User,
    execution_id: object,
    moves: list[tuple[str, str, int]],
    remaining_minor: int,
    at: datetime,
) -> None:
    """`moves`: (destination type, destination name, amount) for each successful allocation."""
    if not moves:
        return
    lines = [
        (f"{name} wallet" if kind == "wallet" else name, naira(amount))
        for kind, name, amount in moves
    ]
    total = sum(amount for _, _, amount in moves)
    lines += [
        ("Total moved", naira(total)),
        ("Left in salary account", naira(remaining_minor)),
        ("Date", when(user, at)),
    ]
    _queue(
        session,
        user,
        "split_summary",
        f"split_summary:{execution_id}",
        f"Hi {user.first_name}, your salary has been split by your rules.",
        lines,
        (
            "Salary split",
            f"{naira(total)} moved by your split rules. {naira(remaining_minor)} is left in your "
            "salary account.",
            f"/splits/executions/{execution_id}",
        ),
    )


def transfer_receipt(
    session: Session,
    user: User,
    allocation_id: object,
    name: str,
    amount_minor: int,
    at: datetime,
) -> None:
    _queue(
        session,
        user,
        "transfer_receipt",
        f"transfer_receipt:{allocation_id}",
        f"Hi {user.first_name}, your transfer is complete.",
        [("Amount", naira(amount_minor)), ("To", name), ("Date", when(user, at))],
        ("Transfer sent", f"{naira(amount_minor)} sent to {name}.", "/splits"),
    )


def transfer_failed(
    session: Session,
    user: User,
    transaction_id: object,
    name: str,
    amount_minor: int,
    reason: str,
    at: datetime,
) -> None:
    """A payout didn't go through; its money is back in the salary account."""
    _queue(
        session,
        user,
        "transfer_failed",
        f"transfer_failed:{transaction_id}",
        f"Hi {user.first_name}, a transfer didn't go through. The money is back in your "
        "salary account.",
        [("Amount", naira(amount_minor)), ("To", name), ("Why", reason), ("Date", when(user, at))],
        ("Transfer didn't go through", f"{naira(amount_minor)} to {name} was returned.", "/splits"),
    )


def wallet_target_reached(
    session: Session,
    user: User,
    allocation_id: object,
    wallet_name: str,
    target_minor: int,
    balance_minor: int,
    at: datetime,
) -> None:
    _queue(
        session,
        user,
        "wallet_target_reached",
        f"wallet_target_reached:{allocation_id}",
        f"Hi {user.first_name}, your {wallet_name} wallet has reached its target.",
        [
            ("Wallet", wallet_name),
            ("Target", naira(target_minor)),
            ("Balance", naira(balance_minor)),
            ("Date", when(user, at)),
        ],
        (
            "Target reached",
            f"Your {wallet_name} wallet reached its {naira(target_minor)} target.",
            "/wallet",
        ),
    )


def wallet_moved(
    session: Session,
    user: User,
    transaction_id: object,
    wallet_name: str,
    amount_minor: int,
    wallet_balance_minor: int,
    at: datetime,
) -> None:
    _queue(
        session,
        user,
        "wallet_move",
        f"wallet_move:{transaction_id}",
        f"Hi {user.first_name}, you moved money from your {wallet_name} wallet to your salary "
        "account.",
        [
            ("Amount", naira(amount_minor)),
            ("From", f"{wallet_name} wallet"),
            ("To", "Salary account"),
            ("Left in wallet", naira(wallet_balance_minor)),
            ("Date", when(user, at)),
        ],
        (
            "Money moved",
            f"{naira(amount_minor)} moved from your {wallet_name} wallet to your salary account.",
            f"/transactions/{transaction_id}",
        ),
    )
