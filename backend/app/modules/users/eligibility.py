"""Pure onboarding and capability evaluation.

Money-moving services must call :func:`evaluate` themselves as a second line of
defence when those services are implemented.
"""

from dataclasses import dataclass
from enum import StrEnum
from typing import Final

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.kyc.models import KycVerification
from app.modules.salary_account.models import SalaryAccount
from app.modules.split_rules.service import has_activated_rule, has_active_rule
from app.modules.users.models import AccountClosureRequest, User


class Action(StrEnum):
    view_dashboard = "view_dashboard"
    manage_profile = "manage_profile"
    view_kyc_status = "view_kyc_status"
    manage_wallets = "manage_wallets"
    manage_beneficiaries = "manage_beneficiaries"
    manage_draft_rules = "manage_draft_rules"
    activate_split_rule = "activate_split_rule"
    move_wallet_to_salary = "move_wallet_to_salary"
    view_salary_account = "view_salary_account"
    run_split_now = "run_split_now"
    start_kyc = "start_kyc"
    request_salary_account = "request_salary_account"
    receive_salary = "receive_salary"
    execute_split = "execute_split"
    beneficiary_transfer = "beneficiary_transfer"


class StepKey(StrEnum):
    email_verification = "email_verification"
    profile = "profile"
    identity = "identity"
    liveness = "liveness"
    salary_account = "salary_account"
    salary_date = "salary_date"
    first_rule = "first_rule"


class ReasonCode(StrEnum):
    ACCOUNT_SUSPENDED = "ACCOUNT_SUSPENDED"
    EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED"
    PROFILE_INCOMPLETE = "PROFILE_INCOMPLETE"
    KYC_NOT_STARTED = "KYC_NOT_STARTED"
    KYC_IN_PROGRESS = "KYC_IN_PROGRESS"
    KYC_ACTION_REQUIRED = "KYC_ACTION_REQUIRED"
    KYC_PENDING_REVIEW = "KYC_PENDING_REVIEW"
    KYC_REJECTED = "KYC_REJECTED"
    KYC_REVERIFICATION_REQUIRED = "KYC_REVERIFICATION_REQUIRED"
    SALARY_ACCOUNT_NOT_REQUESTED = "SALARY_ACCOUNT_NOT_REQUESTED"
    SALARY_ACCOUNT_PENDING = "SALARY_ACCOUNT_PENDING"
    SALARY_ACCOUNT_FAILED = "SALARY_ACCOUNT_FAILED"
    SALARY_ACCOUNT_SUSPENDED = "SALARY_ACCOUNT_SUSPENDED"
    ACCOUNT_CLOSING = "ACCOUNT_CLOSING"


@dataclass(frozen=True)
class EligibilitySnapshot:
    user_status: str
    email_verified: bool
    profile_complete: bool
    kyc_status: str
    profile_in_progress: bool = False
    identity_status: str = "not_started"
    liveness_status: str = "not_started"
    salary_account_status: str | None = None
    has_active_rule: bool = False
    expected_salary_day: int | None = None
    # A closure request is pending (FR-25): money can come in, but not go out.
    closing: bool = False


@dataclass(frozen=True)
class Denial:
    reason_code: ReasonCode
    message: str
    unlock_step: StepKey | None


@dataclass(frozen=True)
class Eligibility:
    allowed: dict[Action, bool]
    denials: dict[Action, Denial]


_GENERAL_ACTIONS: Final[frozenset[Action]] = frozenset(
    {
        Action.view_dashboard,
        Action.manage_profile,
        Action.view_kyc_status,
        Action.manage_wallets,
        Action.manage_beneficiaries,
        Action.manage_draft_rules,
    }
)
_KYC_ACTIONS: Final[frozenset[Action]] = frozenset(
    {
        Action.request_salary_account,
        Action.receive_salary,
        Action.activate_split_rule,
        Action.execute_split,
        Action.run_split_now,
        Action.beneficiary_transfer,
        Action.move_wallet_to_salary,
    }
)
_SALARY_ACTIVE_ACTIONS: Final[frozenset[Action]] = frozenset(
    {
        Action.view_salary_account,
        Action.execute_split,
        Action.run_split_now,
        Action.beneficiary_transfer,
        Action.move_wallet_to_salary,
    }
)


def _kyc_denial(snapshot: EligibilitySnapshot) -> Denial:
    mapping = {
        "not_started": (
            ReasonCode.KYC_NOT_STARTED,
            "Verify your identity to continue onboarding.",
            StepKey.identity,
        ),
        "in_progress": (
            ReasonCode.KYC_IN_PROGRESS,
            "Finish your identity verification to continue.",
            StepKey.identity,
        ),
        "action_required": (
            ReasonCode.KYC_ACTION_REQUIRED,
            "Update your identity verification details to continue.",
            StepKey.identity,
        ),
        "pending_review": (
            ReasonCode.KYC_PENDING_REVIEW,
            "Your verification is being reviewed. We'll email you when it's done.",
            None,
        ),
        "rejected": (
            ReasonCode.KYC_REJECTED,
            "Your identity verification was not approved. Review the required next steps.",
            StepKey.identity,
        ),
        "reverification_required": (
            ReasonCode.KYC_REVERIFICATION_REQUIRED,
            "Please verify your identity again to continue.",
            StepKey.identity,
        ),
    }
    reason, message, step = mapping.get(snapshot.kyc_status, mapping["not_started"])
    return Denial(reason, message, step)


def _salary_denial(status: str | None) -> Denial:
    mapping = {
        None: (
            ReasonCode.SALARY_ACCOUNT_NOT_REQUESTED,
            "Set up your salary account to use this feature.",
            StepKey.salary_account,
        ),
        "pending": (
            ReasonCode.SALARY_ACCOUNT_PENDING,
            "Your salary account is being set up.",
            None,
        ),
        "failed": (
            ReasonCode.SALARY_ACCOUNT_FAILED,
            "Your salary account setup needs attention.",
            StepKey.salary_account,
        ),
        "suspended": (
            ReasonCode.SALARY_ACCOUNT_SUSPENDED,
            "Your salary account is suspended. Contact support to continue.",
            None,
        ),
    }
    reason, message, step = mapping.get(status, mapping[None])
    return Denial(reason, message, step)


# Blocked while the account is closing. Salary still arrives, and wallets can still be moved
# back to the salary account so the balance can be paid out.
_CLOSING_BLOCKED_ACTIONS: Final[frozenset[Action]] = frozenset(
    {
        Action.execute_split,
        Action.run_split_now,
        Action.beneficiary_transfer,
        Action.activate_split_rule,
    }
)


def evaluate(snapshot: EligibilitySnapshot) -> Eligibility:
    allowed: dict[Action, bool] = {}
    denials: dict[Action, Denial] = {}
    for action in Action:
        denial: Denial | None = None
        if snapshot.user_status != "active":
            denial = Denial(ReasonCode.ACCOUNT_SUSPENDED, "Your account is not active.", None)
        elif not snapshot.email_verified:
            denial = Denial(
                ReasonCode.EMAIL_NOT_VERIFIED,
                "Verify your email to continue.",
                StepKey.email_verification,
            )
        elif snapshot.closing and action in _CLOSING_BLOCKED_ACTIONS:
            denial = Denial(
                ReasonCode.ACCOUNT_CLOSING,
                "Your account is being closed, so money can't move out.",
                None,
            )
        elif action == Action.start_kyc:
            if not snapshot.profile_complete:
                denial = Denial(
                    ReasonCode.PROFILE_INCOMPLETE,
                    "Complete your profile to continue.",
                    StepKey.profile,
                )
        elif action in _KYC_ACTIONS or action == Action.view_salary_account:
            if not snapshot.profile_complete:
                denial = Denial(
                    ReasonCode.PROFILE_INCOMPLETE,
                    "Complete your profile to continue.",
                    StepKey.profile,
                )
            elif snapshot.kyc_status != "approved":
                denial = _kyc_denial(snapshot)
            elif action in _SALARY_ACTIVE_ACTIONS and snapshot.salary_account_status != "active":
                denial = _salary_denial(snapshot.salary_account_status)
            elif action == Action.receive_salary and snapshot.salary_account_status in {
                None,
                "suspended",
            }:
                denial = _salary_denial(snapshot.salary_account_status)
        elif action not in _GENERAL_ACTIONS:
            denial = Denial(
                ReasonCode.ACCOUNT_SUSPENDED, "This feature is not available yet.", None
            )
        allowed[action] = denial is None
        if denial is not None:
            denials[action] = denial
    return Eligibility(allowed=allowed, denials=denials)


def build_snapshot(session: Session, user: User) -> EligibilitySnapshot:
    verification = session.scalar(
        select(KycVerification)
        .where(KycVerification.user_id == user.id)
        .order_by(KycVerification.created_at.desc())
    )
    salary_account = session.scalar(select(SalaryAccount).where(SalaryAccount.user_id == user.id))
    return EligibilitySnapshot(
        user_status=user.status,
        email_verified=user.email_verified_at is not None,
        profile_complete=bool(user.country_code and user.phone_e164),
        profile_in_progress=bool(user.country_code or user.phone_e164),
        kyc_status=verification.overall_status if verification else user.kyc_status,
        identity_status=verification.identity_status if verification else "not_started",
        liveness_status=verification.liveness_status if verification else "not_started",
        salary_account_status=salary_account.status if salary_account else None,
        # Set up once is enough: deleting every rule later doesn't reopen onboarding.
        has_active_rule=has_active_rule(session, user.id) or has_activated_rule(session, user.id),
        expected_salary_day=user.expected_salary_day,
        closing=session.scalar(
            select(AccountClosureRequest.id).where(
                AccountClosureRequest.user_id == user.id,
                AccountClosureRequest.status == "pending",
            )
        )
        is not None,
    )


def _salary_step_status(snapshot: EligibilitySnapshot) -> str:
    """
    locked until ID approval; then in_progress while the account is created automatically
    ("Creating your salary account"); complete when active; failed when opening failed.
    """
    status = snapshot.salary_account_status
    if status == "active":
        return "complete"
    if snapshot.kyc_status != "approved":
        return "locked"
    if status == "failed":
        return "failed"
    if status == "suspended":
        return "action_required"
    return "in_progress"


def _salary_step_reason(snapshot: EligibilitySnapshot) -> ReasonCode | None:
    return {
        "active": None,
        "pending": ReasonCode.SALARY_ACCOUNT_PENDING,
        "failed": ReasonCode.SALARY_ACCOUNT_FAILED,
        "suspended": ReasonCode.SALARY_ACCOUNT_SUSPENDED,
    }.get(snapshot.salary_account_status or "", ReasonCode.SALARY_ACCOUNT_NOT_REQUESTED)


def onboarding(
    snapshot: EligibilitySnapshot,
) -> tuple[list[dict[str, object]], StepKey | None, bool]:
    """Build the ordered onboarding presentation from a previously loaded snapshot."""
    profile_status = (
        "complete"
        if snapshot.profile_complete
        else "in_progress"
        if snapshot.profile_in_progress
        else "not_started"
    )
    kyc_reason = {
        "not_started": ReasonCode.KYC_NOT_STARTED,
        "in_progress": ReasonCode.KYC_IN_PROGRESS,
        "action_required": ReasonCode.KYC_ACTION_REQUIRED,
        "pending_review": ReasonCode.KYC_PENDING_REVIEW,
        "rejected": ReasonCode.KYC_REJECTED,
        "reverification_required": ReasonCode.KYC_REVERIFICATION_REQUIRED,
    }.get(snapshot.kyc_status, ReasonCode.KYC_NOT_STARTED)
    steps: list[dict[str, object]] = [
        {
            "key": StepKey.email_verification,
            "title": "Verify your email",
            "status": "complete" if snapshot.email_verified else "not_started",
            "required_for": list(Action),
            "blocking_reason": None if snapshot.email_verified else ReasonCode.EMAIL_NOT_VERIFIED,
        },
        {
            "key": StepKey.profile,
            "title": "Complete your profile",
            "status": profile_status,
            "required_for": [
                Action.activate_split_rule,
                Action.move_wallet_to_salary,
                Action.view_salary_account,
                Action.run_split_now,
            ],
            "blocking_reason": None if snapshot.profile_complete else ReasonCode.PROFILE_INCOMPLETE,
        },
        {
            "key": StepKey.identity,
            "title": "Verify your identity",
            "status": "complete" if snapshot.kyc_status == "approved" else snapshot.identity_status,
            "required_for": [
                Action.activate_split_rule,
                Action.move_wallet_to_salary,
                Action.view_salary_account,
                Action.run_split_now,
            ],
            "blocking_reason": None if snapshot.kyc_status == "approved" else kyc_reason,
        },
        {
            "key": StepKey.liveness,
            "title": "Complete liveness check",
            # An approved verification covers liveness, whatever Didit's own liveness field says.
            "status": "complete"
            if snapshot.kyc_status == "approved" or snapshot.liveness_status == "not_started"
            else snapshot.liveness_status,
            "required_for": [
                Action.activate_split_rule,
                Action.move_wallet_to_salary,
                Action.view_salary_account,
                Action.run_split_now,
            ],
            "blocking_reason": None,
        },
        {
            "key": StepKey.salary_account,
            "title": "Add salary source",
            "status": _salary_step_status(snapshot),
            "required_for": [
                Action.request_salary_account,
                Action.view_salary_account,
                Action.receive_salary,
                Action.run_split_now,
            ],
            "blocking_reason": _salary_step_reason(snapshot),
        },
        {
            "key": StepKey.salary_date,
            "title": "Set your salary date",
            "status": "complete" if snapshot.expected_salary_day else "not_started",
            "required_for": [],
            "blocking_reason": None,
        },
        {
            "key": StepKey.first_rule,
            "title": "Set your first rule",
            "status": "locked"
            if snapshot.salary_account_status != "active"
            else "complete"
            if snapshot.has_active_rule
            else "action_required",
            "required_for": [],
            "blocking_reason": None,
        },
    ]
    complete = {"complete"}
    completed_count = sum(step["status"] in complete for step in steps)
    next_step = next(
        (
            StepKey(str(step["key"]))
            for step in steps
            if step["status"] not in {"complete", "pending_review"}
        ),
        None,
    )
    return steps, next_step, completed_count == len(steps)
