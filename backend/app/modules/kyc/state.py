from dataclasses import dataclass
from enum import StrEnum


class NextActionCode(StrEnum):
    START_VERIFICATION = "START_VERIFICATION"
    CONTINUE_VERIFICATION = "CONTINUE_VERIFICATION"
    RESUME_VERIFICATION = "RESUME_VERIFICATION"
    WAIT_FOR_REVIEW = "WAIT_FOR_REVIEW"
    START_NEW_VERIFICATION = "START_NEW_VERIFICATION"
    CONTACT_SUPPORT = "CONTACT_SUPPORT"


@dataclass(frozen=True)
class StateResult:
    overall_status: str
    identity_status: str
    liveness_status: str
    next_action: NextActionCode
    reason: str | None


#: A verification replaced by a newer one. Closed for good: later provider updates are ignored, so
#: it can never reopen next to its replacement (one open verification per user).
SUPERSEDED = "superseded"


def can_transition(current: str, incoming: str) -> bool:
    if current == SUPERSEDED:
        return False
    if current == incoming:
        return True
    if current == "approved":
        return incoming == "reverification_required"
    if current in {"rejected", "action_required"}:
        return incoming in {
            "rejected",
            "action_required",
            "in_progress",
            "pending_review",
            "approved",
        }
    return True


def next_action(status: str) -> dict[str, str]:
    result = map_provider_status(status)
    return {
        "code": result.next_action.value,
        "message": result.reason or "Continue verification.",
        "step": "identity",
    }


def map_provider_status(
    status: str, identity: str = "not_started", liveness: str = "not_started"
) -> StateResult:
    mapping = {
        "Not Started": ("in_progress", NextActionCode.CONTINUE_VERIFICATION),
        "In Progress": ("in_progress", NextActionCode.CONTINUE_VERIFICATION),
        "In Review": ("pending_review", NextActionCode.WAIT_FOR_REVIEW),
        "Declined": ("rejected", NextActionCode.START_NEW_VERIFICATION),
        "Resubmitted": ("action_required", NextActionCode.RESUME_VERIFICATION),
        "Abandoned": ("action_required", NextActionCode.START_NEW_VERIFICATION),
        "Expired": ("action_required", NextActionCode.START_NEW_VERIFICATION),
        "Kyc Expired": ("reverification_required", NextActionCode.START_NEW_VERIFICATION),
        "Awaiting User": ("in_progress", NextActionCode.CONTINUE_VERIFICATION),
    }
    if status == "Approved":
        # Didit's session decision is final: its workflow passed, or a reviewer approved it in the
        # console (which leaves the per-check statuses as they were, e.g. "In Review"). A check
        # the workflow doesn't run (no liveness reported) isn't required.
        return StateResult(
            "approved",
            "passed",
            "passed" if liveness == "passed" else "not_required",
            NextActionCode.WAIT_FOR_REVIEW,
            None,
        )
    overall, action = mapping.get(status, ("pending_review", NextActionCode.WAIT_FOR_REVIEW))
    return StateResult(overall, identity, liveness, action, None)
