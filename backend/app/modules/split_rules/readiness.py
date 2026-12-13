"""Whether a rule would move money at the next split, and why not (FR-17).

Kept apart from service.py because it needs the eligibility evaluator, which itself imports
service.has_active_rule.
"""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.split_rules.models import SplitRule
from app.modules.split_rules.service import Destination
from app.modules.users.eligibility import Action, build_snapshot, evaluate
from app.modules.users.models import User

# Bank payouts need a payment gateway. Until PAYOUTS_MODE=provider turns them on, beneficiary rules
# are saved and shown, but a split leaves their share in the salary account and says why.
TRANSFERS_UNAVAILABLE = ("TRANSFERS_UNAVAILABLE", "Bank transfers aren't available yet.")
DESTINATION_ARCHIVED = ("DESTINATION_ARCHIVED", "Its wallet or beneficiary was removed.")


@dataclass(frozen=True)
class Reason:
    code: str
    message: str


def execute_denial(session: Session, user: User) -> Reason | None:
    """Why splits can't run for this user at all (onboarding), or None."""
    eligibility = evaluate(build_snapshot(session, user))
    if eligibility.allowed[Action.execute_split]:
        return None
    denial = eligibility.denials[Action.execute_split]
    return Reason(denial.reason_code.value, denial.message)


def destination_reason(destination: Destination | None) -> Reason | None:
    """Why money can't go to this destination right now, or None."""
    if destination is None or destination.archived:
        return Reason(*DESTINATION_ARCHIVED)
    if destination.type == "beneficiary" and get_settings().payouts_mode != "provider":
        return Reason(*TRANSFERS_UNAVAILABLE)
    return None


def reasons_for(
    rule: SplitRule, destination: Destination | None, account_denial: Reason | None
) -> list[Reason]:
    reasons: list[Reason] = []
    if rule.status == "draft":
        reasons.append(
            Reason("RULE_DRAFT", "This rule is a draft. Activate it to start splitting.")
        )
    elif rule.status == "paused":
        reasons.append(Reason("RULE_PAUSED", "This rule is paused."))
    if (reason := destination_reason(destination)) is not None:
        reasons.append(reason)
    if account_denial is not None:
        reasons.append(account_denial)
    return reasons
