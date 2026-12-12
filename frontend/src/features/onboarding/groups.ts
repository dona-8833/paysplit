import { stepPath } from "./step-routes"
import { findStep, isActionable, unlockingStep } from "./steps"
import type { Onboarding, OnboardingStep, StepKey } from "./types"

/**
 * The three onboarding stages people see (Figma "Complete Onboarding"), each covering one or more
 * of the server's steps. The server stays the source of truth; this only groups its steps.
 */
export const ONBOARDING_GROUPS = [
  {
    id: "signup",
    title: "Signup Account",
    description: "Create your Paysplit account",
    steps: ["email_verification"],
  },
  {
    id: "kyc",
    title: "Complete KYC",
    description: "Verify using a government-issued ID",
    steps: ["profile", "identity", "liveness"],
  },
  {
    id: "setup",
    title: "Setup Checklist",
    description: "Add salary source and set your first rule.",
    steps: ["salary_account", "salary_date", "first_rule"],
  },
] as const satisfies readonly { id: string; title: string; description: string; steps: readonly StepKey[] }[]

export type GroupId = (typeof ONBOARDING_GROUPS)[number]["id"]

export type GroupState =
  /** Every step in the group is done. */
  | { status: "complete" }
  /** Something can be done now; `to` is the first step to open. */
  | { status: "actionable"; started: boolean; to: string }
  /** Waiting on a review; nothing to do. */
  | { status: "pending_review" }
  /** Blocked until an earlier step is done. */
  | { status: "locked"; unlockedBy: OnboardingStep | undefined }

export type OnboardingGroup = (typeof ONBOARDING_GROUPS)[number] & GroupState

/** The group's open state, from its steps' server statuses. */
function groupState(onboarding: Onboarding, keys: readonly StepKey[]): GroupState {
  // KYC is done once the identity is approved, like "Signup Account" once the email is verified,
  // even if one of its server steps (liveness) lags behind the decision.
  if (keys.includes("identity") && onboarding.kyc_status === "approved") return { status: "complete" }
  const steps = keys.map((key) => findStep(onboarding, key)).filter((step) => step !== undefined)
  if (steps.every((step) => step.status === "complete")) return { status: "complete" }
  const open = steps.find((step) => isActionable(step))
  if (open) {
    const started = steps.some((step) => step.status !== "not_started" && step.status !== "locked")
    // KYC opens on its own landing route, which resumes at the right step.
    const to = keys.includes("profile") ? "/kyc" : stepPath(open.key)
    return { status: "actionable", started, to }
  }
  if (steps.some((step) => step.status === "pending_review")) return { status: "pending_review" }
  const locked = steps.find((step) => step.status === "locked")
  return { status: "locked", unlockedBy: locked ? unlockingStep(onboarding, locked.key) : undefined }
}

export function onboardingGroups(onboarding: Onboarding): OnboardingGroup[] {
  return ONBOARDING_GROUPS.map((group) => ({ ...group, ...groupState(onboarding, group.steps) }))
}

/** The group that holds the server's next step. */
export function groupOf(step: StepKey | null | undefined) {
  return ONBOARDING_GROUPS.find((group) => (group.steps as readonly StepKey[]).includes(step as StepKey))
}

/** Progress across the three groups, rounded up as in the design (1 of 3 shows 34%). */
export function groupProgress(onboarding: Onboarding) {
  const groups = onboardingGroups(onboarding)
  const done = groups.filter((group) => group.status === "complete").length
  return { done, total: groups.length, percent: Math.ceil((done / groups.length) * 100) }
}
