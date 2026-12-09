import { useSyncExternalStore } from "react"

/**
 * Which onboarding milestones the user has finished.
 * Kept in localStorage until the onboarding API exists, so the dashboard can
 * switch from its empty state to the populated one after setup.
 */
export type OnboardingProgress = {
  signup: boolean
  kyc: boolean
  setup: boolean
}

const STORAGE_KEY = "paysplit.onboarding"
const INITIAL: OnboardingProgress = { signup: true, kyc: false, setup: false }
const listeners = new Set<() => void>()

let cached: OnboardingProgress | null = null

function read(): OnboardingProgress {
  if (cached) return cached
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<OnboardingProgress> | null
    cached = { ...INITIAL, ...stored }
  } catch {
    cached = INITIAL
  }
  return cached
}

export function completeOnboardingStep(step: keyof OnboardingProgress) {
  cached = { ...read(), [step]: true }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cached))
  } catch {
    // Storage can be unavailable (private mode); progress then lasts for this session only.
  }
  listeners.forEach((notify) => notify())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOnboardingProgress() {
  return useSyncExternalStore(subscribe, read, () => INITIAL)
}

/** Share of onboarding finished, as a whole percentage (signup alone counts as 34%, as in the design). */
export function onboardingPercent(progress: OnboardingProgress) {
  const done = [progress.signup, progress.kyc, progress.setup].filter(Boolean).length
  return Math.ceil((done / 3) * 100)
}
