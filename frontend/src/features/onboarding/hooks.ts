import { useRef } from "react"
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import { useAccessToken } from "@/features/auth/hooks"
import { isApiError, NETWORK_ERROR } from "@/lib/api-client"
import { timeZoneForCountry } from "@/lib/format"

import {
  getCountries,
  getKycConfig,
  getKycStatus,
  getOnboarding,
  getProfile,
  refreshKycStatus,
  startKycSession,
  syncKycSession,
  updateProfile,
} from "./api"
import type { KycStatusOut, ProfileOut, ProfileUpdate } from "./kyc-types"
import type { Action, KycStatus, StepKey } from "./types"
import { forgetIdNumber, heldIdNumber } from "./id-number-store"
import { rememberVerification } from "./verification-store"

export const onboardingKey = ["me", "onboarding"] as const
const authMeKey = ["auth", "me"] as const
export const countriesKey = ["meta", "countries"] as const
export const profileKey = ["me", "profile"] as const
export const kycConfigKey = ["kyc", "config"] as const
export const kycStatusKey = ["kyc", "status"] as const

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

/**
 * "Tier 2" once the customer is verified and has a salary account; "Tier 1" until then. It doesn't
 * depend on wallets or split rules, so deleting them never takes a customer back to Tier 1.
 */
export function useTier() {
  const steps = useOnboarding().data?.steps ?? []
  const done = (key: string) => steps.some((step) => step.key === key && step.status === "complete")
  return done("identity") && done("salary_account") ? "Tier 2" : "Tier 1"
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

/** Call after any KYC or profile mutation: onboarding, /auth/me and the KYC status. */
function invalidateKyc(queryClient: QueryClient) {
  return Promise.all([
    invalidateOnboarding(queryClient),
    queryClient.invalidateQueries({ queryKey: kycStatusKey }),
  ])
}

const ONE_HOUR = 60 * 60_000

export function useCountries() {
  return useQuery({ queryKey: countriesKey, queryFn: getCountries, staleTime: ONE_HOUR })
}

export function useProfile() {
  const token = useAccessToken()
  return useQuery({ queryKey: profileKey, queryFn: getProfile, enabled: Boolean(token) })
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: ProfileUpdate) => updateProfile(body),
    onSuccess: async (profile: ProfileOut) => {
      queryClient.setQueryData(profileKey, profile)
      // The ID methods offered depend on the country.
      void queryClient.invalidateQueries({ queryKey: kycConfigKey })
      await invalidateKyc(queryClient)
    },
  })
}

/** The zone we show times in: Africa/Lagos for Nigerian profiles, otherwise the browser's own. */
export function useTimeZone() {
  return timeZoneForCountry(useProfile().data?.country_code)
}

export function useKycConfig() {
  const token = useAccessToken()
  return useQuery({ queryKey: kycConfigKey, queryFn: getKycConfig, enabled: Boolean(token) })
}

/** Statuses where the provider or a reviewer may change the result at any moment. */
const WAITING: KycStatus[] = ["in_progress", "pending_review"]
const FAST_POLL_MS = 5_000
const SLOW_POLL_MS = 60_000
const FAST_POLL_WINDOW_MS = 2 * 60_000

export function isWaitingStatus(status: KycStatus | undefined) {
  return status !== undefined && WAITING.includes(status)
}

/**
 * The poll delay: every 5 s for the first 2 minutes of waiting, then every 60 s.
 * Returns false (no polling) when nothing is pending.
 */
export function kycPollInterval(status: KycStatus | undefined, waitingSinceMs: number, nowMs: number) {
  if (!isWaitingStatus(status)) return false
  return nowMs - waitingSinceMs < FAST_POLL_WINDOW_MS ? FAST_POLL_MS : SLOW_POLL_MS
}

/**
 * GET /kyc/status. With `poll` (KYC pages), refetches while the verification is in progress or in
 * review, and pauses while the tab is hidden. When the status changes, onboarding is refreshed so
 * locked actions update everywhere.
 */
export function useKycStatus({ poll = false }: { poll?: boolean } = {}) {
  const token = useAccessToken()
  const queryClient = useQueryClient()
  const waitingSince = useRef<number | null>(null)

  return useQuery({
    queryKey: kycStatusKey,
    queryFn: async () => {
      const previous = queryClient.getQueryData<KycStatusOut>(kycStatusKey)
      const next = await getKycStatus()
      if (previous && previous.overall_status !== next.overall_status) void invalidateOnboarding(queryClient)
      return next
    },
    enabled: Boolean(token),
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      if (!poll) return false
      const status = query.state.data?.overall_status
      if (!isWaitingStatus(status)) {
        waitingSince.current = null
        return false
      }
      waitingSince.current ??= Date.now()
      return kycPollInterval(status, waitingSince.current, Date.now())
    },
  })
}

function isNetworkError(error: unknown) {
  return isApiError(error) && error.code === NETWORK_ERROR
}

/**
 * POST /kyc/sessions. Pass a fresh `idempotencyKey` per attempt (when the user presses Start);
 * network failures are retried with the same key so they can't open a second session.
 */
export function useStartKycSession() {
  const queryClient = useQueryClient()
  return useMutation({
    // A typed BVN/NIN is read from memory here rather than passed in, so it never sits in the
    // mutation cache's variables.
    mutationFn: ({ method, idempotencyKey }: { method: string; idempotencyKey: string }) =>
      startKycSession(method, idempotencyKey, heldIdNumber(method)),
    retry: (failureCount, error) => failureCount < 2 && isNetworkError(error),
    onSuccess: async (session) => {
      forgetIdNumber()
      rememberVerification(session.verification_id)
      await invalidateKyc(queryClient)
    },
  })
}

/** POST /kyc/sessions/{id}/sync: the server's latest view of the verification after the user returns. */
export function useSyncKycSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (verificationId: string) => syncKycSession(verificationId),
    onSuccess: async (status) => {
      queryClient.setQueryData(kycStatusKey, status)
      await invalidateKyc(queryClient)
    },
  })
}

/** POST /kyc/status/refresh: "Check again" while in review. An approval also opens the salary account. */
export function useRefreshKycStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: refreshKycStatus,
    onSuccess: async (status) => {
      queryClient.setQueryData(kycStatusKey, status)
      await Promise.all([
        invalidateKyc(queryClient),
        // Not imported from salary-account/hooks, which imports this module.
        queryClient.invalidateQueries({ queryKey: ["salary-account"] }),
      ])
    },
  })
}

/** A new Idempotency-Key for one attempt (the shared generator in lib/idempotency.ts). */
export { newIdempotencyKey } from "@/lib/idempotency"
