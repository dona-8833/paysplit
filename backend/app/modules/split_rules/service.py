"""Split rule validation and business logic.

Split rules aren't stored yet (FR-14). Wallets and beneficiaries ask here for the rule that feeds
them, so the answers change in one place once rules exist.
"""

from typing import Literal
from uuid import UUID

from sqlalchemy.orm import Session

DestinationType = Literal["wallet", "beneficiary"]


def linked_rule_for(
    session: Session, destination_type: DestinationType, destination_id: UUID
) -> dict[str, object] | None:
    """The rule sending money to this destination: {id, name, method, value, priority, status}."""
    return None


def delete_rules_for(
    session: Session, destination_type: DestinationType, destination_id: UUID
) -> None:
    """Removes the rules that feed a destination being removed (no-op until FR-14)."""
    return None


def has_active_rule(session: Session, user_id: UUID) -> bool:
    """Whether the user has an active split rule (onboarding step first_rule). False until FR-14."""
    return False
