import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { useSignedIn } from "@/features/destinations/hooks"
import { dashboardPeriodKey } from "@/features/transactions/keys"
import { isIsoDate } from "@/lib/dates"

import { getDashboardSummary } from "./api"
import { PERIOD_KEYS, type DashboardPeriodQuery, type PeriodKey } from "./types"

export const DASHBOARD_STALE_MS = 30_000

export const PERIOD_NAMES: Record<PeriodKey, string> = {
  this_month: "This month",
  last_month: "Last month",
  last_3_months: "Last 3 months",
  year_to_date: "Year to date",
  custom: "Custom",
}

/** ?period=…&from=…&to=… -> the period to load; a custom period without valid dates isn't sent yet. */
export function periodFromParams(params: URLSearchParams): DashboardPeriodQuery {
  const key = params.get("period")
  if (!PERIOD_KEYS.includes(key as PeriodKey)) return { key: "this_month" }
  if (key !== "custom") return { key: key as PeriodKey }
  const from = params.get("from")
  const to = params.get("to")
  return { key: "custom", from: isIsoDate(from) ? from : undefined, to: isIsoDate(to) ? to : undefined }
}

export function isPeriodReady(period: DashboardPeriodQuery) {
  return period.key !== "custom" || Boolean(period.from && period.to && period.from <= period.to)
}

/** GET /dashboard/summary for a period: fresh for 30 s, refetched when the tab regains focus. */
export function useDashboardSummary(period: DashboardPeriodQuery) {
  return useQuery({
    queryKey: dashboardPeriodKey(period),
    queryFn: () => getDashboardSummary(period),
    enabled: useSignedIn() && isPeriodReady(period),
    staleTime: DASHBOARD_STALE_MS,
    refetchOnWindowFocus: true,
    // The last figures stay while a new period loads or a custom range is half-entered.
    placeholderData: keepPreviousData,
  })
}
