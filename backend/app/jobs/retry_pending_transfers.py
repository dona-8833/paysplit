"""Moves pending beneficiary payouts on (PAYOUTS_MODE=provider): sends any not yet sent, reads
the outcome of those in flight, and returns money for payouts the provider never received.

Safe to run as often as you like (every 5-15 minutes is plenty): each payout is locked while it
is handled, and the provider reference is fixed, so nothing is paid twice.

    python -m app.jobs.retry_pending_transfers
"""

import asyncio
import logging

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import initialize_engine
from app.modules.payouts import service as payouts

logger = logging.getLogger(__name__)


async def run() -> dict[str, int]:
    counts: dict[str, int] = {}
    engine = initialize_engine()
    with Session(bind=engine) as session:
        ids = payouts.pending_ids(session)
    for transaction_id in ids:
        try:
            with Session(bind=engine) as session:
                status = await payouts.advance(session, transaction_id)
        except Exception:  # noqa: BLE001 - one stuck payout must not stop the others
            logger.exception("Payout %s could not be advanced", transaction_id)
            status = "error"
        counts[status] = counts.get(status, 0) + 1
    return counts


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    if get_settings().payouts_mode != "provider":
        raise SystemExit("PAYOUTS_MODE is not 'provider': there are no payouts to send.")
    print(asyncio.run(run()))
