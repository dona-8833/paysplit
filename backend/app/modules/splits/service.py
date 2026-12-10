from sqlalchemy.orm import Session

from app.modules.users.eligibility import Action
from app.modules.users.models import User
from app.modules.users.policy import Decision, check_financial_action


def can_execute_for(session: Session, user: User) -> Decision:
    """The split engine must call this before executing saved split rules."""
    return check_financial_action(session, user, Action.execute_split)


def on_salary_confirmed(payment: object) -> None:
    """Hook for the future split engine; salary confirmation never splits here."""
    return None


def has_active_rule(user_id: object) -> bool:
    """FR-14 interface; no split-rule persistence exists yet."""
    return False
