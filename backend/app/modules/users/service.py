from uuid import UUID

from sqlalchemy.orm import Session

from app.modules.users.eligibility import Eligibility, EligibilitySnapshot, build_snapshot, evaluate
from app.modules.users.models import User
from app.modules.users.repository import get_by_id


def require_user(session: Session, user_id: UUID) -> User:
    user = get_by_id(session, user_id)
    if user is None:
        raise ValueError("User not found")
    return user


def get_eligibility(session: Session, user: User) -> tuple[EligibilitySnapshot, Eligibility]:
    snapshot = build_snapshot(session, user)
    return snapshot, evaluate(snapshot)
