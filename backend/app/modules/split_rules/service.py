"""Split rules (FR-14 to FR-17): storage, validation and state changes.

Wallets, beneficiaries and the eligibility evaluator import from here, so this module must not
import the eligibility evaluator itself (readiness lives in the router).
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.modules.beneficiaries.models import Beneficiary
from app.modules.split_rules.models import SplitRule
from app.modules.wallets.models import Wallet

DestinationType = Literal["wallet", "beneficiary"]
RULE_STATUSES = ("draft", "active", "paused")
MAX_BP = 10_000
# Generous ceiling for a fixed amount: ₦100bn in kobo.
MAX_FIXED_MINOR = 10_000_000_000_000


def now() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class Destination:
    type: str
    id: UUID
    name: str
    category: str
    masked_account: str | None
    archived: bool
    ledger_account_id: UUID | None = None
    bank_name: str | None = None


def resolve_destination(
    session: Session, user_id: UUID, destination_type: str, destination_id: UUID
) -> Destination | None:
    """The user's wallet or beneficiary, archived ones too (for history); None if not theirs."""
    if destination_type == "wallet":
        wallet = session.scalar(
            select(Wallet).where(Wallet.id == destination_id, Wallet.user_id == user_id)
        )
        if wallet is None:
            return None
        return Destination(
            "wallet",
            wallet.id,
            wallet.name,
            wallet.category,
            None,
            wallet.archived_at is not None,
            wallet.ledger_account_id,
        )
    if destination_type == "beneficiary":
        person = session.scalar(
            select(Beneficiary).where(
                Beneficiary.id == destination_id, Beneficiary.user_id == user_id
            )
        )
        if person is None:
            return None
        return Destination(
            "beneficiary",
            person.id,
            person.name,
            person.category,
            f"******{person.account_last4}",
            person.archived_at is not None,
            bank_name=person.bank_name,
        )
    return None


def _live(user_id: UUID):  # type: ignore[no-untyped-def]
    return select(SplitRule).where(SplitRule.user_id == user_id, SplitRule.deleted_at.is_(None))


def ordered(query):  # type: ignore[no-untyped-def]
    """Execution order: priority, then the order rules were created."""
    return query.order_by(SplitRule.priority, SplitRule.created_at, SplitRule.id)


def list_rules(session: Session, user_id: UUID, status: str = "all") -> list[SplitRule]:
    query = _live(user_id)
    if status != "all":
        query = query.where(SplitRule.status == status)
    return list(session.scalars(ordered(query)).all())


def active_rules(session: Session, user_id: UUID) -> list[SplitRule]:
    return list_rules(session, user_id, "active")


def get_owned(session: Session, user_id: UUID, rule_id: UUID) -> SplitRule:
    rule = session.scalar(_live(user_id).where(SplitRule.id == rule_id))
    if rule is None:
        raise AppError("NOT_FOUND", "Split rule not found.", 404)
    return rule


def rule_value(rule: SplitRule) -> int:
    """Kobo for fixed rules, basis points for percentages."""
    value = rule.fixed_amount_minor if rule.method == "fixed" else rule.percentage_bp
    return int(value or 0)


def requested_minor(rule: SplitRule, base_minor: int) -> int:
    """What a rule asks for: its amount, or its share of the whole salary (rounded down)."""
    if rule.method == "fixed":
        return int(rule.fixed_amount_minor or 0)
    return base_minor * int(rule.percentage_bp or 0) // MAX_BP


# Used by wallets, beneficiaries and onboarding.


def _rule_for(session: Session, destination_type: str, destination_id: UUID) -> SplitRule | None:
    return session.scalar(
        select(SplitRule).where(
            SplitRule.destination_type == destination_type,
            SplitRule.destination_id == destination_id,
            SplitRule.deleted_at.is_(None),
        )
    )


def linked_rule_for(
    session: Session, destination_type: DestinationType, destination_id: UUID
) -> dict[str, object] | None:
    """The rule sending money to this destination: {id, name, method, value, priority, status}."""
    rule = _rule_for(session, destination_type, destination_id)
    if rule is None:
        return None
    return {
        "id": rule.id,
        "name": rule.name,
        "method": rule.method,
        "value": rule_value(rule),
        "priority": rule.priority,
        "status": rule.status,
    }


def delete_rules_for(
    session: Session, destination_type: DestinationType, destination_id: UUID
) -> None:
    """Removes the rule that feeds a destination being removed. Its split history is kept."""
    rule = _rule_for(session, destination_type, destination_id)
    if rule is not None:
        rule.deleted_at = now()


def has_active_rule(session: Session, user_id: UUID) -> bool:
    """Whether the user has an active split rule (onboarding step first_rule)."""
    return session.scalar(_live(user_id).where(SplitRule.status == "active").limit(1)) is not None


def has_activated_rule(session: Session, user_id: UUID) -> bool:
    """Whether the user has ever activated a split rule, even one since paused or deleted. The
    first_rule onboarding step stays done once it was done: deleting rules later doesn't send the
    user back to setup."""
    return (
        session.scalar(
            select(SplitRule.id)
            .where(SplitRule.user_id == user_id, SplitRule.activated_at.is_not(None))
            .limit(1)
        )
        is not None
    )


# Changes


def _invalid(field: str, message: str) -> AppError:
    return AppError("VALIDATION_ERROR", message, 422, fields={field: message})


def check_value(method: str, value: int) -> tuple[int | None, int | None]:
    """(fixed_amount_minor, percentage_bp) for a method and value, or a 422 on the value field."""
    if method == "fixed":
        if not 0 < value <= MAX_FIXED_MINOR:
            raise _invalid("value", "Enter an amount above zero.")
        return value, None
    if method == "percentage":
        if not 0 < value <= MAX_BP:
            raise _invalid("value", "Use a percentage from 0.01% to 100%.")
        return None, value
    raise _invalid("method", "Choose fixed amount or percentage.")


def _usable_destination(
    session: Session,
    user_id: UUID,
    destination_type: str,
    destination_id: UUID,
    except_rule: UUID | None,
) -> Destination:
    destination = resolve_destination(session, user_id, destination_type, destination_id)
    if destination is None or destination.archived:
        raise AppError(
            "DESTINATION_NOT_FOUND",
            "That wallet or beneficiary doesn't exist or was removed.",
            404,
            fields={"destination_id": "Choose another destination."},
        )
    existing = _rule_for(session, destination_type, destination_id)
    if existing is not None and existing.id != except_rule:
        raise AppError(
            "DESTINATION_HAS_RULE",
            "This destination already has a split rule. Change that rule instead.",
            409,
            details={"rule_id": str(existing.id)},
        )
    return destination


def create_rule(
    session: Session,
    user_id: UUID,
    *,
    name: str,
    destination_type: str,
    destination_id: UUID,
    method: str,
    value: int,
    priority: int,
) -> SplitRule:
    count = session.scalar(
        select(func.count())
        .select_from(SplitRule)
        .where(SplitRule.user_id == user_id, SplitRule.deleted_at.is_(None))
    )
    if (count or 0) >= get_settings().max_split_rules_per_user:
        raise AppError("RULE_LIMIT_REACHED", "You've reached the split rule limit.", 409)
    fixed, bp = check_value(method, value)
    _usable_destination(session, user_id, destination_type, destination_id, None)
    rule = SplitRule(
        id=uuid4(),
        user_id=user_id,
        name=name,
        destination_type=destination_type,
        destination_id=destination_id,
        method=method,
        fixed_amount_minor=fixed,
        percentage_bp=bp,
        priority=priority,
        status="draft",
        version=1,
        created_at=now(),
        updated_at=now(),
    )
    session.add(rule)
    session.flush()
    return rule


def update_rule(session: Session, rule: SplitRule, changes: dict[str, object]) -> SplitRule:
    """Applies the fields sent. Any change bumps the version, making open previews stale."""
    if "name" in changes:
        rule.name = str(changes["name"])
    if "priority" in changes:
        rule.priority = int(changes["priority"])  # type: ignore[call-overload]
    if "destination_type" in changes or "destination_id" in changes:
        destination_type = str(changes.get("destination_type", rule.destination_type))
        destination_id = changes.get("destination_id", rule.destination_id)
        assert isinstance(destination_id, UUID)
        if (destination_type, destination_id) != (rule.destination_type, rule.destination_id):
            _usable_destination(session, rule.user_id, destination_type, destination_id, rule.id)
            rule.destination_type, rule.destination_id = destination_type, destination_id
    if "method" in changes or "value" in changes:
        method = str(changes.get("method", rule.method))
        if method != rule.method and "value" not in changes:
            raise _invalid("value", "Enter a value for the new method.")
        value = int(changes.get("value", rule_value(rule)))  # type: ignore[call-overload]
        rule.method = method
        rule.fixed_amount_minor, rule.percentage_bp = check_value(method, value)
    if changes:
        rule.version += 1
        rule.updated_at = now()
    session.flush()
    return rule


def activate(session: Session, user_id: UUID, rule: SplitRule) -> SplitRule:
    if rule.status == "active":
        return rule
    destination = resolve_destination(session, user_id, rule.destination_type, rule.destination_id)
    if destination is None or destination.archived:
        raise AppError(
            "DESTINATION_ARCHIVED",
            "This rule's destination was removed. Choose another before activating.",
            409,
        )
    rule.status = "active"
    rule.activated_at = now()
    rule.paused_at = None
    rule.version += 1
    rule.updated_at = now()
    return rule


def pause(rule: SplitRule) -> SplitRule:
    if rule.status == "paused":
        return rule
    if rule.status != "active":
        raise AppError("RULE_NOT_ACTIVE", "Only active rules can be paused.", 409)
    rule.status = "paused"
    rule.paused_at = now()
    rule.version += 1
    rule.updated_at = now()
    return rule


def resume(session: Session, user_id: UUID, rule: SplitRule) -> SplitRule:
    if rule.status == "draft":
        raise AppError("RULE_IS_DRAFT", "Activate this draft rule instead.", 409)
    return activate(session, user_id, rule)


def delete(rule: SplitRule) -> None:
    rule.deleted_at = now()
    rule.version += 1
