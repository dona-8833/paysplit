import type { CursorPage } from "@/hooks/useCursorPages"
import { api } from "@/lib/api-client"

import {
  toExecutionDetail,
  toOverview,
  toPreview,
  type ExecutionDetail,
  type ExecutionFilter,
  type ExecutionSummary,
  type RunNowPreview,
  type SplitsOverview,
} from "./types"

type Raw = Record<string, unknown>

export async function getSplitsOverview(): Promise<SplitsOverview> {
  return toOverview(await api.get<Raw>("/splits/overview"))
}

export async function getRunNowPreview(): Promise<RunNowPreview> {
  return toPreview(await api.get<Raw>("/splits/run-now/preview"))
}

/** One `idempotencyKey` per reviewed preview; a retry of the same confirmation sends the same key. */
export async function runNow(previewToken: string, idempotencyKey: string): Promise<ExecutionDetail> {
  return toExecutionDetail(
    await api.post<Raw>(
      "/splits/run-now",
      { preview_token: previewToken },
      { headers: { "Idempotency-Key": idempotencyKey } },
    ),
  )
}

export function listExecutions(status: ExecutionFilter, cursor: string | null, limit: number) {
  const search = new URLSearchParams({ limit: String(limit) })
  if (status !== "all") search.set("status", status)
  if (cursor) search.set("cursor", cursor)
  return api.get<CursorPage<ExecutionSummary>>(`/splits/executions?${search}`)
}

export async function getExecution(executionId: string): Promise<ExecutionDetail> {
  return toExecutionDetail(await api.get<Raw>(`/splits/executions/${encodeURIComponent(executionId)}`))
}
