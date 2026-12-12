import { useEffect, useRef } from "react"
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import { useAccessToken } from "@/features/auth/hooks"
import { invalidateOnboarding, newIdempotencyKey, useCapability } from "@/features/onboarding/hooks"
import { isApiError, NETWORK_ERROR } from "@/lib/api-client"

import {
  getSalaryAccount,
  getSalarySchedule,
  requestSalaryAccount,
  retrySalaryAccount,
  updateSalarySchedule,
  type IncomeDetails,
} from "./api"
import type { SalaryAccount, SalaryAccountStatus } from "./types"

export const salaryAccountKey = ["salary-account"] as const
export const salaryScheduleKey = ["me", "salary-schedule"] as const

const FAST_POLL_MS = 10_000
const SLOW_POLL_MS = 60_000
const FAST_POLL_WINDOW_MS = 2 * 60_000

/** While the account is being provisioned: every 10 s for 2 minutes, then every 60 s. Otherwise none. */
export function salaryAccountPollInterval(status: SalaryAccountStatus | undefined, pendingSinceMs: number, nowMs: number) {
  if (status !== "pending") return false
  return nowMs - pendingSinceMs < FAST_POLL_WINDOW_MS ? FAST_POLL_MS : SLOW_POLL_MS
}

/** The delay after `elapsedMs` of waiting: every 10 s for the first 2 minutes, then every 60 s. */
export function salarySetupPollDelay(elapsedMs: number) {
  return elapsedMs < FAST_POLL_WINDOW_MS ? FAST_POLL_MS : SLOW_POLL_MS
}

/**
 * While the server creates the salary account (onboarding step salary_account is in_progress), refreshes
 * onboarding and the salary account together on the 10 s / 60 s schedule. Stops as soon as `creating`
 * turns false: the step became complete (active) or failed. Skips ticks while the tab is hidden.
 */
export function useSalarySetupPolling(creating: boolean) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!creating) return
    const startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      timer = setTimeout(
        () => {
          if (!document.hidden) {
            void Promise.all([
              invalidateOnboarding(queryClient),
              queryClient.invalidateQueries({ queryKey: salaryAccountKey }),
            ])
          }
          schedule()
        },
        salarySetupPollDelay(Date.now() - startedAt),
      )
    }
    schedule()
    return () => clearTimeout(timer)
  }, [creating, queryClient])
}

/**
 * GET /salary-account. Only fetched once the server lets the user request an account (after KYC),
 * since asking earlier is refused with 403. Polls while the account is pending, paused while the
 * tab is hidden; a status change refreshes onboarding so locked actions update.
 */
export function useSalaryAccount() {
  const token = useAccessToken()
  const queryClient = useQueryClient()
  const capability = useCapability("request_salary_account")
  const pendingSince = useRef<number | null>(null)

  const query = useQuery({
    queryKey: salaryAccountKey,
    queryFn: async () => {
      const previous = queryClient.getQueryData<SalaryAccount>(salaryAccountKey)
      const next = await getSalaryAccount()
      if (previous && previous.status !== next.status) void invalidateOnboarding(queryClient)
      return next
    },
    enabled: Boolean(token) && capability.allowed,
    refetchIntervalInBackground: false,
    refetchInterval: (current) => {
      const status = current.state.data?.status
      if (status !== "pending") {
        pendingSince.current = null
        return false
      }
      pendingSince.current ??= Date.now()
      return salaryAccountPollInterval(status, pendingSince.current, Date.now())
    },
  })
  return { ...query, capability }
}

function afterAccountChange(queryClient: QueryClient, account: SalaryAccount) {
  queryClient.setQueryData(salaryAccountKey, account)
  return invalidateOnboarding(queryClient)
}

function isNetworkError(error: unknown) {
  return isApiError(error) && error.code === NETWORK_ERROR
}

/**
 * POST /salary-account. Keeps one Idempotency-Key per attempt: network failures retry with it, and a
 * later "Try again" after a network failure reuses it, so a lost reply can't open a second account.
 */
export function useRequestSalaryAccount() {
  const queryClient = useQueryClient()
  const attemptKey = useRef<string | null>(null)
  return useMutation({
    mutationFn: (fields: Record<string, string>) => {
      attemptKey.current ??= newIdempotencyKey()
      return requestSalaryAccount(fields, attemptKey.current)
    },
    retry: (failureCount, error) => failureCount < 2 && isNetworkError(error),
    // The variables can hold sensitive provisioning fields: drop them as soon as nothing observes them.
    gcTime: 0,
    onSuccess: async (account) => {
      attemptKey.current = null
      await afterAccountChange(queryClient, account)
    },
    onError: (error) => {
      if (!isNetworkError(error)) attemptKey.current = null
    },
  })
}

export function useRetrySalaryAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: retrySalaryAccount,
    onSuccess: (account) => afterAccountChange(queryClient, account),
  })
}

/** GET /me/salary-schedule: the expected salary day and the estimated dates it gives. */
export function useSalarySchedule() {
  const token = useAccessToken()
  return useQuery({ queryKey: salaryScheduleKey, queryFn: getSalarySchedule, enabled: Boolean(token) })
}

/** PUT /me/salary-schedule; refreshes the account, onboarding (["me","onboarding"]) and schedule. */
export function useUpdateSalarySchedule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (variables: number | { day: number; income: IncomeDetails }) =>
      typeof variables === "number"
        ? updateSalarySchedule(variables)
        : updateSalarySchedule(variables.day, variables.income),
    onSuccess: async (schedule) => {
      queryClient.setQueryData(salaryScheduleKey, schedule)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: salaryAccountKey }),
        queryClient.invalidateQueries({ queryKey: salaryScheduleKey }),
        invalidateOnboarding(queryClient),
      ])
    },
  })
}
