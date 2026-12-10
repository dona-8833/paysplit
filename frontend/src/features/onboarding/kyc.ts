import type { StepKey } from "./types"

/** The three stages shown in the stepper, in order. */
export const KYC_STAGES = ["Profile Basics", "Identity Verification", "Biometrics Liveness"] as const

/** Server onboarding step behind each stage, in stage order. */
export const KYC_STAGE_KEYS = ["profile", "identity", "liveness"] as const satisfies readonly StepKey[]

/** Routed steps under /kyc, each mapped to the stage (and server step) it belongs to. */
export const KYC_STEPS = [
  { path: "profile", stage: 0, key: "profile" },
  { path: "identity", stage: 1, key: "identity" },
  { path: "liveness", stage: 2, key: "liveness" },
] as const
