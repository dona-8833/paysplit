"""Sends queued notifications once the transaction that queued them has committed.

`notify` only records a notification. For the types in `SEND_AFTER_COMMIT`, `send_after_commit`
remembers its id on the session. Once that session has committed and let go of its connection,
a worker thread delivers it with `dispatch` on a session of its own. A rollback forgets the ids,
and a row that a rolled-back savepoint took away is skipped by `dispatch`, so nothing is sent for
work that didn't happen.
"""

import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID

from sqlalchemy import Connection, Engine, event
from sqlalchemy.orm import Session, SessionTransaction

from app.modules.notifications.dispatcher import dispatch

logger = logging.getLogger(__name__)

#: Email types sent as they happen, once the work that queued them has committed: money updates,
#: and account emails (welcome, security alerts, closure, verification result, account ready).
#: `notify` hands every email of these types to `send_after_commit`.
SEND_AFTER_COMMIT = frozenset(
    {
        "salary_received",
        "split_summary",
        "transfer_receipt",
        "transfer_failed",
        "wallet_target_reached",
        "wallet_move",
        "welcome",
        "security_alert",
        "account_closure",
        "kyc_result",
        "salary_account_ready",
    }
)
_PENDING = "notifications_to_send"
_COMMITTED = "notifications_committed"
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="notifications")


def send_after_commit(session: Session, notification_id: UUID) -> None:
    session.info.setdefault(_PENDING, []).append(notification_id)


def _deliver(engine: Engine, ids: list[UUID]) -> None:
    for notification_id in ids:
        try:
            with Session(bind=engine) as session:
                dispatch(session, notification_id)
        except Exception:  # noqa: BLE001 - one failed email must not stop the others
            logger.exception("Notification %s could not be sent", notification_id)


def _submit(job: Callable[[], None]) -> None:
    """Runs `job` off the request; tests replace this to run it in place."""
    _executor.submit(job)


@event.listens_for(Session, "after_commit")
def _mark_committed(session: Session) -> None:
    if session.info.get(_PENDING):
        session.info[_COMMITTED] = session.info.pop(_PENDING)


@event.listens_for(Session, "after_rollback")
def _forget_rolled_back(session: Session) -> None:
    session.info.pop(_PENDING, None)


@event.listens_for(Session, "after_transaction_end")
def _send_committed(session: Session, transaction: SessionTransaction) -> None:
    if transaction.parent is not None:
        return
    ids = session.info.pop(_COMMITTED, None)
    if not ids:
        return
    bind = session.get_bind()
    engine = bind.engine if isinstance(bind, Connection) else bind
    _submit(lambda: _deliver(engine, ids))
