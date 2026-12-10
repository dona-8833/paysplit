"""Single financial-action policy layer above the FR-02 eligibility evaluator."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.modules.users.eligibility import Action, build_snapshot, evaluate
from app.modules.users.models import User


@dataclass(frozen=True)
class Decision:
    allowed: bool
    code: str | None = None
    message: str | None = None
    details: dict[str, object] | None = None


def authorize_payment(user: User, action: Action, context: dict[str, object] | None = None) -> bool:
    """Step-up authorization hook; add transaction PIN/re-authentication here later."""
    return True


def check_financial_action(
    session: Session,
    user: User,
    action: Action,
    amount_minor: int | None = None,
    source_account: Any = None,
) -> Decision:
    """Check eligibility, limits, funds, and authorization in that order.

    Background workers must call this function directly; FastAPI dependencies are
    not a substitute for service-level enforcement.
    """
    eligibility = evaluate(build_snapshot(session, user))
    if not eligibility.allowed[action]:
        denial = eligibility.denials[action]
        return Decision(
            False,
            "ACTION_RESTRICTED",
            denial.message,
            {
                "action": action.value,
                "reason_code": denial.reason_code.value,
                "unlock_step": denial.unlock_step.value if denial.unlock_step else None,
            },
        )
    if amount_minor is not None and amount_minor <= 0:
        return Decision(
            False, "LIMIT_EXCEEDED", "The amount is outside the allowed transaction limits."
        )
    if amount_minor is not None:
        country_limits = getattr(
            __import__("app.core.config", fromlist=["get_settings"]).get_settings(),
            "financial_limits",
            {},
        ).get(user.country_code or "", {})
        tier_limits = country_limits.get(
            "approved" if user.kyc_status == "approved" else "default", {}
        )
        per_txn = tier_limits.get("per_txn_minor")
        if per_txn is not None and amount_minor > per_txn:
            return Decision(
                False,
                "LIMIT_EXCEEDED",
                "This amount exceeds your transaction limit.",
                {
                    "limit_minor": per_txn,
                    "used_minor": 0,
                    "resets_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
                },
            )
    if source_account is not None and amount_minor is not None:
        available = int(getattr(source_account, "balance_minor", 0))
        if available < amount_minor:
            return Decision(
                False,
                "INSUFFICIENT_FUNDS",
                "There are not enough available funds.",
                {"available_minor": available},
            )
    if not authorize_payment(user, action, {"amount_minor": amount_minor}):
        return Decision(False, "AUTHORISATION_REQUIRED", "Additional authorization is required.")
    return Decision(True)


def assert_allowed(decision: Decision) -> None:
    if decision.allowed:
        return
    status = 409 if decision.code == "INSUFFICIENT_FUNDS" else 403
    raise AppError(
        decision.code or "ACTION_RESTRICTED",
        decision.message or "Action is restricted.",
        status,
        details=decision.details,
    )
