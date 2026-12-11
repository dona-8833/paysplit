import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { beneficiariesKey, useSignedIn, walletsKey } from "@/features/destinations/hooks"
import { invalidateOnboarding, useCapability, type CapabilityState } from "@/features/onboarding/hooks"
import { salaryAccountKey, salaryScheduleKey } from "@/features/salary-account/hooks"
import { rulesKey } from "@/features/split-rules/hooks"
import { invalidateMoneyViews } from "@/features/transactions/keys"
import { useCursorPages } from "@/hooks/useCursorPages"

import { runNowReason } from "./format"
import { getExecution, getRunNowPreview, getSplitsOverview, listExecutions, runNow } from "./api"
import type { ExecutionDetail, ExecutionFilter, ExecutionStatus } from "./types"

export const splitsKey = ["splits"] as const
export const splitsOverviewKey = ["splits", "overview"] as const
export const runNowPreviewKey = ["splits", "run-now", "preview"] as const
export const executionsKey = (filter: ExecutionFilter) => ["splits", "executions", filter] as const
export const executionKey = (id: string) => ["splits", "executions", id] as const

export const EXECUTION_PAGE_SIZE = 10
/** While a split is still settling, its detail is refreshed this often. */
export const EXECUTION_POLL_MS = 15_000

const UNSETTLED: ExecutionStatus[] = ["pending", "processing"]

export function isUnsettled(status: ExecutionStatus | undefined) {
  return status !== undefined && UNSETTLED.includes(status)
}

export function useSplitsOverview() {
  return useQuery({ queryKey: splitsOverviewKey, queryFn: getSplitsOverview, enabled: useSignedIn() })
}

/**
 * GET /splits/run-now/preview, loaded when the Run Now review opens. It isn't refetched behind the
 * user's back (focus, reconnect): a new preview means a new review.
 */
export function useRunNowPreview(enabled: boolean) {
  return useQuery({
    queryKey: runNowPreviewKey,
    queryFn: getRunNowPreview,
    enabled: useSignedIn() && enabled,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

/** POST /splits/run-now. The caller passes the key made when the review opened. */
export function useRunNow() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ previewToken, idempotencyKey }: { previewToken: string; idempotencyKey: string }) =>
      runNow(previewToken, idempotencyKey),
    onSuccess: (execution) => {
      queryClient.setQueryData(executionKey(execution.id), execution)
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: splitsKey, predicate: (query) => query.queryKey[2] !== execution.id }),
        queryClient.invalidateQueries({ queryKey: salaryAccountKey }),
        queryClient.invalidateQueries({ queryKey: salaryScheduleKey }),
        queryClient.invalidateQueries({ queryKey: walletsKey }),
        queryClient.invalidateQueries({ queryKey: beneficiariesKey }),
        queryClient.invalidateQueries({ queryKey: rulesKey }),
        invalidateMoneyViews(queryClient),
        invalidateOnboarding(queryClient),
      ])
    },
  })
}

export function useExecutions(filter: ExecutionFilter) {
  return useCursorPages(
    executionsKey(filter),
    (cursor) => listExecutions(filter, cursor, EXECUTION_PAGE_SIZE),
    useSignedIn(),
  )
}

/** GET /splits/executions/{id}; polled every 15 s while the split is pending or processing. */
export function useExecution(id: string | undefined) {
  return useQuery({
    queryKey: executionKey(id ?? ""),
    queryFn: () => getExecution(id!),
    enabled: useSignedIn() && Boolean(id),
    refetchInterval: (query) => (isUnsettled((query.state.data as ExecutionDetail | undefined)?.status) ? EXECUTION_POLL_MS : false),
    refetchIntervalInBackground: false,
  })
}

/**
 * Whether Run Now may be pressed: onboarding first (run_split_now), then the server's own answer
 * from /splits/overview (e.g. no new salary to split). Undefined means "use the capability".
 */
export function useRunNowState(): CapabilityState | undefined {
  const capability = useCapability("run_split_now")
  const overview = useSplitsOverview()
  if (!capability.allowed) return undefined
  if (overview.isPending) return { allowed: false, message: null, reasonCode: null, unlockStep: null, isLoading: true }
  const runNow = overview.data?.run_now
  if (runNow && !runNow.allowed) {
    return {
      allowed: false,
      message: runNowReason(runNow.reason_code, runNow.message),
      reasonCode: runNow.reason_code,
      unlockStep: null,
      isLoading: false,
    }
  }
  return undefined
}
