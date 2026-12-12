import type { ExecutionAllocation } from "@/features/splits/types"

import type { AdminExecutionSummary } from "../users/schemas"

export type SalaryPaymentRow = {
  id: string
  reference: string | null
  user: { id: string; full_name: string; email?: string | null }
  amount_minor: number
  currency: string
  status: "received" | "confirmed" | "reversed"
  status_label: string
  split_state: "split" | "not_split" | "waiting" | "not_applicable"
  split_state_label: string
  auto_split_skipped_reason: string | null
  origin: "customer" | "admin_test_payin"
  origin_label: string
  is_test: boolean
  pay_cycle: string | null
  received_at: string
  confirmed_at: string | null
  provider: string
  provider_reference: string
}

export type SalaryPaymentDetail = SalaryPaymentRow & {
  sender_name: string | null
  sender_account_masked: string | null
  narration: string | null
  salary_account: { id: string; account_number_masked: string; bank_name: string; is_test: boolean }
  transaction: { id: string; reference: string; status?: string } | null
  journal: { id: string; reference?: string; posted_at?: string } | null
  webhook: { received_at: string; event_type: string; verified_at: string | null } | null
  verification: { status_raw: string; verified_amount_minor: number; paid_at: string | null } | null
  split: { execution: AdminExecutionSummary; allocations: ExecutionAllocation[] } | null
  skipped_message: string | null
  payin_run: { id: string; reference: string; admin_name: string } | null
  timeline: { at: string; label: string }[]
}

export type SalaryPaymentFilters = {
  user_id?: string
  q?: string
  from?: string
  to?: string
  status?: string
  split_state?: string
  origin?: string
}

export const PAYMENT_STATUSES = [
  { value: "received", label: "Received" },
  { value: "confirmed", label: "Confirmed" },
  { value: "reversed", label: "Reversed" },
]
export const SPLIT_STATES = [
  { value: "split", label: "Split" },
  { value: "not_split", label: "Not split" },
  { value: "waiting", label: "Waiting" },
  { value: "not_applicable", label: "Not applicable" },
]
export const ORIGINS = [
  { value: "customer", label: "Customer" },
  { value: "admin_test_payin", label: "Admin test pay-in" },
]

/** Check a Lagos date range: from ≤ to, at most 366 days. Returns the problem, or null. */
export function rangeProblem(from?: string, to?: string) {
  if (!from || !to) return null
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
  if (days < 0) return "The start date must be on or before the end date."
  if (days > 366) return "Choose a range of 366 days or less."
  return null
}
