import { adminApi } from "../lib/admin-api-client"
import type { PayinAllocation, PayinFilters, PayinPreview, PayinReview, PayinRunDetail, PayinRunSummary } from "./schemas"

const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

/**
 * The full account number of a run's payment instructions. It is kept out of the query cache: held
 * here in memory, by run id, for the instructions card only, and dropped on admin sign-out.
 */
const instructionNumbers = new Map<string, string>()

export const instructionAccountNumber = (runId: string) => instructionNumbers.get(runId) ?? null

export function forgetInstructionNumbers() {
  instructionNumbers.clear()
}

/** A run with its lists present, allocations in execution order and the account number set aside. */
export function toRunDetail(raw: PayinRunDetail): PayinRunDetail {
  if (raw.instructions?.account_number) instructionNumbers.set(raw.id, raw.instructions.account_number)
  return {
    ...raw,
    instructions: raw.instructions ? { ...raw.instructions, account_number: "" } : null,
    timeline: list(raw.timeline),
    split: raw.split
      ? { ...raw.split, allocations: [...list<PayinAllocation>(raw.split.allocations)].sort((a, b) => a.position - b.position) }
      : null,
    actions: raw.actions ?? { can_cancel: false, can_check_provider: false, check_available_at: null, can_split_now: false },
  }
}

export function filtersToParams(filters: object, cursor?: string | null, limit = 20) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "" && value !== "all") params.set(key, String(value))
  }
  if (cursor) params.set("cursor", cursor)
  params.set("limit", String(limit))
  return params
}

export const getPayinReview = (userId: string) =>
  adminApi.get<PayinReview>(`/admin/payins/review?${new URLSearchParams({ user_id: userId })}`)

export const getPayinPreview = (userId: string, amountMinor: number) =>
  adminApi.get<PayinPreview>(`/admin/payins/preview?${new URLSearchParams({ user_id: userId, amount_minor: String(amountMinor) })}`)

export async function startPayin(body: { user_id: string; amount_minor: number; note?: string }, idempotencyKey: string) {
  return toRunDetail(await adminApi.post<PayinRunDetail>("/admin/payins", body, { idempotencyKey }))
}

export const listPayins = (filters: PayinFilters, cursor: string | null) =>
  adminApi.get<{ items: PayinRunSummary[]; next_cursor: string | null }>(`/admin/payins?${filtersToParams(filters, cursor)}`)

const run = (id: string) => `/admin/payins/${encodeURIComponent(id)}`

export const getPayin = async (id: string) => toRunDetail(await adminApi.get<PayinRunDetail>(run(id)))
export const checkPayin = async (id: string) => toRunDetail(await adminApi.post<PayinRunDetail>(`${run(id)}/check`))
export const cancelPayin = async (id: string) => toRunDetail(await adminApi.post<PayinRunDetail>(`${run(id)}/cancel`))
export const splitPayin = async (id: string, idempotencyKey: string) =>
  toRunDetail(await adminApi.post<PayinRunDetail>(`${run(id)}/split`, undefined, { idempotencyKey }))
