import { ACTIONS, type Action, type Capability, type Onboarding, type OnboardingStep } from "@/features/onboarding/types"

const STEPS: OnboardingStep[] = [
  { key: "email_verification", title: "Verify email", status: "complete", required_for: [], blocking_reason: null },
  { key: "profile", title: "Profile basics", status: "complete", required_for: [], blocking_reason: null },
  { key: "identity", title: "Identity verification", status: "not_started", required_for: [], blocking_reason: "KYC_NOT_STARTED" },
  { key: "liveness", title: "Liveness check", status: "locked", required_for: [], blocking_reason: "KYC_NOT_STARTED" },
  {
    key: "salary_account",
    title: "Add salary source",
    status: "locked",
    required_for: [],
    blocking_reason: "SALARY_ACCOUNT_NOT_REQUESTED",
  },
  { key: "salary_date", title: "Salary date", status: "not_started", required_for: [], blocking_reason: null },
  { key: "first_rule", title: "Set your first rule", status: "locked", required_for: [], blocking_reason: null },
]

export const ALLOWED: Capability = { allowed: true, reason_code: null, message: null, unlock_step: null }

export const LOCKED_BY_KYC: Capability = {
  allowed: false,
  reason_code: "KYC_NOT_STARTED",
  message: "Verify your identity to activate split rules.",
  unlock_step: "identity",
}

/** A verified user part-way through onboarding: profile done, identity next. */
export function makeOnboarding(
  overrides: Partial<Omit<Onboarding, "capabilities">> & { capabilities?: Partial<Record<Action, Capability>> } = {},
): Onboarding {
  const { capabilities, ...rest } = overrides
  const base = Object.fromEntries(ACTIONS.map((action) => [action, ALLOWED])) as Record<Action, Capability>
  return {
    steps: STEPS,
    next_step: "identity",
    completed_count: 2,
    total_count: 7,
    is_complete: false,
    kyc_status: "not_started",
    ...rest,
    capabilities: {
      ...base,
      activate_split_rule: LOCKED_BY_KYC,
      move_wallet_to_salary: { ...LOCKED_BY_KYC, message: null },
      view_salary_account: { ...LOCKED_BY_KYC, reason_code: "SALARY_ACCOUNT_NOT_REQUESTED", message: null },
      run_split_now: LOCKED_BY_KYC,
      request_salary_account: { ...LOCKED_BY_KYC, message: null },
      receive_salary: { ...LOCKED_BY_KYC, message: null },
      execute_split: { ...LOCKED_BY_KYC, message: null },
      beneficiary_transfer: { ...LOCKED_BY_KYC, message: null },
      ...capabilities,
    },
  }
}

/** Replaces the step with `key` by `patch`. */
export function withStep(onboarding: Onboarding, key: OnboardingStep["key"], patch: Partial<OnboardingStep>): Onboarding {
  return { ...onboarding, steps: onboarding.steps.map((step) => (step.key === key ? { ...step, ...patch } : step)) }
}
