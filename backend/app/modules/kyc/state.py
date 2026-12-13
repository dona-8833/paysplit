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

#: Why a provider approval was held: identity and liveness must both pass (business rule 9.5).
APPROVAL_INCOMPLETE = "Your identity and liveness checks must both pass. We're reviewing it."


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


#: Check statuses we store (ck_kyc_identity_status / ck_kyc_liveness_status).
PART_STATUSES = {"not_started", "in_progress", "passed", "failed", "pending_review", "not_required"}
#: Provider words for a check's status, in case a provider passes them through unmapped.
_PROVIDER_PART_WORDS = {
    "approved": "passed",
    "declined": "failed",
    "in review": "pending_review",
    "not finished": "in_progress",
    "in progress": "in_progress",
    "not started": "not_started",
}


def part_status(value: str) -> str:
    """A check's status as we store it; anything unrecognised counts as still in progress."""
    if value in PART_STATUSES:
        return value
    return _PROVIDER_PART_WORDS.get(value.strip().lower(), "in_progress")


def map_provider_status(
    status: str, identity: str = "not_started", liveness: str = "not_started"
) -> StateResult:
    identity, liveness = part_status(identity), part_status(liveness)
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
        # Business rule 9.5: approved only when identity AND liveness both passed. A reviewer's
        # approval in the Didit console settles a check that was held for review ("In Review"
        # stays on it), so that counts as passed. A check that failed or never ran (no liveness
        # reported) does not: the verification waits for review instead of being approved.
        settled = {"passed", "pending_review"}
        if identity in settled and liveness in settled:
            return StateResult("approved", "passed", "passed", NextActionCode.WAIT_FOR_REVIEW, None)
        return StateResult(
            "pending_review",
            identity,
            liveness,
            NextActionCode.WAIT_FOR_REVIEW,
            APPROVAL_INCOMPLETE,
        )
    overall, action = mapping.get(status, ("pending_review", NextActionCode.WAIT_FOR_REVIEW))
    return StateResult(overall, identity, liveness, action, None)
