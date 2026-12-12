import { adminApi } from "../lib/admin-api-client"
import { filtersToParams } from "../payins/api"
import type { SalaryPaymentDetail, SalaryPaymentFilters, SalaryPaymentRow } from "./schemas"

export const listSalaryPayments = (filters: SalaryPaymentFilters, cursor: string | null, limit = 20) =>
  adminApi.get<{ items: SalaryPaymentRow[]; next_cursor: string | null; total_estimate?: number }>(
    `/admin/salary-payments?${filtersToParams(filters, cursor, limit)}`,
  )

export async function getSalaryPayment(id: string): Promise<SalaryPaymentDetail> {
  const raw = await adminApi.get<SalaryPaymentDetail>(`/admin/salary-payments/${encodeURIComponent(id)}`)
  return {
    ...raw,
    timeline: Array.isArray(raw.timeline) ? raw.timeline : [],
    split: raw.split ? { ...raw.split, allocations: [...(raw.split.allocations ?? [])].sort((a, b) => a.position - b.position) } : null,
  }
}
