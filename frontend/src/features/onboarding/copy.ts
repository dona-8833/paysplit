import type { Action, KycStatus, Onboarding, ReasonCode, StepKey, StepStatus } from "./types"

/** Fallback copy by reason code, used when the server sends no message. */
export const REASON_MESSAGES: Record<string, string> = {
  ACCOUNT_SUSPENDED: "Your account is not active. Contact support to continue.",
  ACCOUNT_CLOSING: "Your account is being closed, so money can't move out.",
  EMAIL_NOT_VERIFIED: "Verify your email to continue.",
  PROFILE_INCOMPLETE: "Complete your profile to continue.",
  KYC_NOT_STARTED: "Verify your identity to continue.",
  KYC_IN_PROGRESS: "Finish verifying your identity to continue.",
  KYC_ACTION_REQUIRED: "Update your identity verification details to continue.",
  KYC_PENDING_REVIEW: "Your verification is being reviewed. We'll email you when it's done.",
  KYC_REJECTED: "Your identity verification was not approved. Review the next steps.",
  KYC_REVERIFICATION_REQUIRED: "Verify your identity again to continue.",
  SALARY_ACCOUNT_NOT_REQUESTED: "Set up your salary account to use this.",
  SALARY_ACCOUNT_PENDING: "Your salary account is being set up.",
  SALARY_ACCOUNT_FAILED: "Your salary account setup needs attention.",
  SALARY_ACCOUNT_SUSPENDED: "Your salary account is suspended. Contact support to continue.",
}

/** What each locked action is for, to build specific copy like "Verify your identity to activate split rules." */
export const ACTION_LABELS: Record<Action, string> = {
  view_dashboard: "see your dashboard",
  manage_profile: "edit your profile",
  view_kyc_status: "see your verification status",
  manage_wallets: "manage wallets",
  manage_beneficiaries: "manage beneficiaries",
  manage_draft_rules: "create split rules",
  activate_split_rule: "activate split rules",
  move_wallet_to_salary: "move money to your salary account",
  view_salary_account: "see your salary account",
  run_split_now: "run a split now",
  start_kyc: "start identity verification",
  request_salary_account: "set up your salary account",
  receive_salary: "receive your salary",
  execute_split: "run your split rules",
  beneficiary_transfer: "send money to beneficiaries",
}

/** Verb phrase for the step that unlocks something: "Verify your identity" + " to " + action. */
const UNLOCK_PHRASES: Record<StepKey, string> = {
  email_verification: "Verify your email",
  profile: "Complete your profile",
  identity: "Verify your identity",
  liveness: "Complete your liveness check",
  salary_account: "Set up your salary account",
  salary_date: "Set your salary date",
  first_rule: "Set your first rule",
}

const GENERIC = "This isn't available yet."

/** Short reasons for badges, e.g. "Not running yet: identity not verified". */
const SHORT_REASONS: Record<string, string> = {
  ACCOUNT_SUSPENDED: "account not active",
  ACCOUNT_CLOSING: "account closing",
  EMAIL_NOT_VERIFIED: "email not verified",
  PROFILE_INCOMPLETE: "profile incomplete",
  KYC_NOT_STARTED: "identity not verified",
  KYC_IN_PROGRESS: "identity check in progress",
  KYC_ACTION_REQUIRED: "identity check needs your input",
  KYC_PENDING_REVIEW: "identity check in review",
  KYC_REJECTED: "identity not approved",
  KYC_REVERIFICATION_REQUIRED: "identity check needed again",
  SALARY_ACCOUNT_NOT_REQUESTED: "no salary account yet",
  SALARY_ACCOUNT_PENDING: "salary account being set up",
  SALARY_ACCOUNT_FAILED: "salary account setup failed",
  SALARY_ACCOUNT_SUSPENDED: "salary account suspended",
}

export function shortReason(reasonCode: ReasonCode | null | undefined) {
  return (reasonCode && SHORT_REASONS[reasonCode]) || "setup not finished"
}

/** The server's message when it sent one; otherwise the local copy for the reason code. */
export function reasonMessage(reasonCode: ReasonCode | null | undefined, serverMessage?: string | null) {
  if (serverMessage) return serverMessage
  return (reasonCode && REASON_MESSAGES[reasonCode]) || GENERIC
}

/** Copy for a locked action, e.g. "Verify your identity to activate split rules." */
export function lockedActionMessage(
  action: Action,
  capability: { reason_code: ReasonCode | null; message: string | null; unlock_step: StepKey | null } | undefined,
) {
  if (capability?.message) return capability.message
  if (capability?.unlock_step) return `${UNLOCK_PHRASES[capability.unlock_step]} to ${ACTION_LABELS[action]}.`
  return reasonMessage(capability?.reason_code)
}

/**
 * Display text for a step's blocking reason. Prefers the server's own wording for that
 * reason code, which arrives on the capabilities it blocks.
 */
export function blockingReasonText(onboarding: Onboarding, reasonCode: ReasonCode | null) {
  if (!reasonCode) return null
  const fromServer = Object.values(onboarding.capabilities).find(
    (capability) => capability.reason_code === reasonCode && capability.message,
  )
  return reasonMessage(reasonCode, fromServer?.message)
}

export function unlockPhrase(step: StepKey) {
  return UNLOCK_PHRASES[step]
}

/** One line about identity verification for the dashboard card, by kyc_status. */
export const KYC_STATUS_TEXT: Record<KycStatus, string> = {
  not_started: "Identity verification: not started.",
  in_progress: "Identity verification: in progress. Pick up where you left off.",
  pending_review: "Identity verification: in review. We'll let you know when it's done.",
  action_required: "Identity verification: we need a few more details from you.",
  approved: "Identity verification: approved.",
  rejected: "Identity verification: not approved. Review the next steps.",
  reverification_required: "Identity verification: please verify your identity again.",
}

/** Short status labels for step lists. */
export const STEP_STATUS_LABELS: Record<StepStatus, string> = {
  complete: "Done",
  in_progress: "In progress",
  pending_review: "In review",
  action_required: "Action needed",
  failed: "Failed",
  not_started: "Not started",
  locked: "Locked",
}
