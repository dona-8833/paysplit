import { useQuery, type QueryClient } from "@tanstack/react-query"

import { useAccessToken } from "@/features/auth/hooks"

import { getOnboarding } from "./api"
import type { Action, StepKey } from "./types"

export const onboardingKey = ["me", "onboarding"] as const
const authMeKey = ["auth", "me"] as const

const THIRTY_SECONDS = 30_000

export function useOnboarding() {
  const token = useAccessToken()
  return useQuery({
    queryKey: onboardingKey,
    queryFn: getOnboarding,
    enabled: Boolean(token),
    staleTime: THIRTY_SECONDS,
    refetchOnWindowFocus: true,
  })
}

export type CapabilityState = {
  allowed: boolean
  /** Server message when the action is blocked (null while loading or when allowed). */
  message: string | null
  reasonCode: string | null
  unlockStep: StepKey | null
  isLoading: boolean
}

/**
 * Whether the signed-in user may do `action`, from the server's capabilities.
 * While onboarding is loading (or failed to load), the action counts as not allowed.
 */
export function useCapability(action: Action): CapabilityState {
  const onboarding = useOnboarding()
  const capability = onboarding.data?.capabilities[action]
  return {
    allowed: capability?.allowed ?? false,
    message: capability?.allowed ? null : (capability?.message ?? null),
    reasonCode: capability?.allowed ? null : (capability?.reason_code ?? null),
    unlockStep: capability?.allowed ? null : (capability?.unlock_step ?? null),
    isLoading: onboarding.isPending,
  }
}

/**
 * Call after any onboarding step mutation succeeds: refreshes the step list and the /auth/me
 * summary so the dashboard card, wizard and locked actions update.
 */
export function invalidateOnboarding(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: onboardingKey }),
    queryClient.invalidateQueries({ queryKey: authMeKey }),
  ])
}
