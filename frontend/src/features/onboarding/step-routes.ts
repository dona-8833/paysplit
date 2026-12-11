import type { StepKey } from "./types"

/**
 * Where each onboarding step is completed. The one place that maps server step keys to routes.
 * - email_verification: verify-email modal (it redirects to sign-up when there is no pending email).
 * - salary_account: placeholder page until the salary account feature (FR-07) is built.
 * - salary_date: the setup checklist, whose income step sets the payday.
 * - first_rule: the split rules page, with the create form open.
 */
export const STEP_PATHS: Record<StepKey, string> = {
  email_verification: "/verify-email",
  profile: "/kyc/profile",
  identity: "/kyc/identity",
  liveness: "/kyc/liveness",
  salary_account: "/salary-account",
  salary_date: "/setup",
  first_rule: "/split-rules?create=new",
}

export function stepPath(step: StepKey) {
  return STEP_PATHS[step]
}

/** The KYC stages shown in the KYC stepper, in order, with the server step behind each. */
export const KYC_STEP_KEYS = ["profile", "identity", "liveness"] as const satisfies readonly StepKey[]
export type KycStepKey = (typeof KYC_STEP_KEYS)[number]

export function isKycStep(step: StepKey | null | undefined): step is KycStepKey {
  return (KYC_STEP_KEYS as readonly string[]).includes(step ?? "")
}
