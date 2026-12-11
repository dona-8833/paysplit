import { toSchedule } from "@/features/salary-account/types"
import { toListItem } from "@/features/transactions/api"
import { api } from "@/lib/api-client"

import type { DashboardPeriodQuery, DashboardSummary } from "./types"

type Raw = Record<string, unknown>

const list = <T,>(value: unknown) => (Array.isArray(value) ? (value as T[]) : [])

/** The summary with list sections defaulted, so a section the server leaves out renders empty. */
export function toSummary(raw: Raw): DashboardSummary {
  const summary = raw as unknown as DashboardSummary
  const runNow = (raw.run_now ?? {}) as Partial<DashboardSummary["run_now"]>
  return {
    ...summary,
    schedule: toSchedule(raw.schedule as Raw | null),
    run_now: {
      allowed: runNow.allowed === true,
      reason_code: runNow.reason_code ?? null,
      message: runNow.message ?? null,
      unallocated_minor: runNow.unallocated_minor ?? 0,
    },
    last_execution: summary.last_execution ?? null,
    recent_splits: list(raw.recent_splits),
    wallets: list(raw.wallets),
    recent_transactions: list<Raw>(raw.recent_transactions).map(toListItem),
    monthly_flow: list(raw.monthly_flow),
    attention: list(raw.attention),
  }
}

export async function getDashboardSummary(period: DashboardPeriodQuery): Promise<DashboardSummary> {
  const params = new URLSearchParams({ period: period.key })
  if (period.key === "custom" && period.from && period.to) {
    params.set("from", period.from)
    params.set("to", period.to)
  }
  return toSummary(await api.get<Raw>(`/dashboard/summary?${params}`))
}
