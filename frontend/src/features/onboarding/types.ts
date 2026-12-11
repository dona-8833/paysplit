/** Types for GET /me/onboarding (FR-02). Mirrors backend app/modules/users/eligibility.py. */

export const ACTIONS = [
  "view_dashboard",
  "manage_profile",
  "view_kyc_status",
  "manage_wallets",
  "manage_beneficiaries",
  "manage_draft_rules",
  "activate_split_rule",
  "move_wallet_to_salary",
  "view_salary_account",
  "run_split_now",
  "start_kyc",
  "request_salary_account",
  "receive_salary",
  "execute_split",
  "beneficiary_transfer",
] as const
export type Action = (typeof ACTIONS)[number]

export const STEP_KEYS = [
  "email_verification",
  "profile",
  "identity",
  "liveness",
  "salary_account",
  "salary_date",
  "first_rule",
] as const
export type StepKey = (typeof STEP_KEYS)[number]

export type StepStatus =
  | "complete"
  | "in_progress"
  | "pending_review"
  | "action_required"
  | "failed"
  | "not_started"
  | "locked"

export type KycStatus =
  | "not_started"
  | "in_progress"
  | "pending_review"
  | "action_required"
  | "approved"
  | "rejected"
  | "reverification_required"

/** Known reason codes; the server may add more, so any string is accepted. */
export type KnownReasonCode =
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_CLOSING"
  | "EMAIL_NOT_VERIFIED"
  | "PROFILE_INCOMPLETE"
  | "KYC_NOT_STARTED"
  | "KYC_IN_PROGRESS"
  | "KYC_ACTION_REQUIRED"
  | "KYC_PENDING_REVIEW"
  | "KYC_REJECTED"
  | "KYC_REVERIFICATION_REQUIRED"
  | "SALARY_ACCOUNT_NOT_REQUESTED"
  | "SALARY_ACCOUNT_PENDING"
  | "SALARY_ACCOUNT_FAILED"
  | "SALARY_ACCOUNT_SUSPENDED"
export type ReasonCode = KnownReasonCode | (string & {})

export type OnboardingStep = {
  key: StepKey
  title: string
  status: StepStatus
  required_for: Action[]
  /** A reason code (e.g. "KYC_REJECTED"), not display text: see reasonMessage(). */
  blocking_reason: ReasonCode | null
}

export type Capability = {
  allowed: boolean
  reason_code: ReasonCode | null
  message: string | null
  unlock_step: StepKey | null
}

export type Onboarding = {
  steps: OnboardingStep[]
  next_step: StepKey | null
  completed_count: number
  total_count: number
  is_complete: boolean
  kyc_status: KycStatus
  capabilities: Record<Action, Capability>
}

/** The summary GET /auth/me now carries. */
export type OnboardingSummary = { next_step: StepKey | null; is_complete: boolean }

/** `details` of a 403 ACTION_RESTRICTED error. */
export type ActionRestrictedDetails = {
  action: Action
  reason_code: ReasonCode
  unlock_step: StepKey | null
}
