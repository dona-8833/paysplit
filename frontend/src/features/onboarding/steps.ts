import type { Onboarding, OnboardingStep, StepKey, StepStatus } from "./types"

/** Statuses where the step can't be (re)submitted from the wizard. */
const SETTLED: StepStatus[] = ["complete", "pending_review", "locked"]

export function findStep(onboarding: Onboarding | undefined, key: StepKey): OnboardingStep | undefined {
  return onboarding?.steps.find((step) => step.key === key)
}

/** Whether the user can open the step's form: not done, not waiting on review, not locked. */
export function isActionable(step: OnboardingStep | undefined) {
  return !step || !SETTLED.includes(step.status)
}

/**
 * The step that must be finished before `key` opens: the closest earlier step the user can act on
 * (skipping steps that are themselves locked), else the closest earlier unfinished one.
 * Used for "unlocks after …" copy, since the server only says a step is locked.
 */
export function unlockingStep(onboarding: Onboarding, key: StepKey): OnboardingStep | undefined {
  const index = onboarding.steps.findIndex((step) => step.key === key)
  const earlier = onboarding.steps.slice(0, Math.max(index, 0)).reverse()
  return (
    earlier.find((step) => step.status !== "complete" && step.status !== "locked") ??
    earlier.find((step) => step.status !== "complete")
  )
}
