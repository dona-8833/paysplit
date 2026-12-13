/** GET /dashboard/summary (FR-21). Money is integer kobo; dates are "YYYY-MM-DD" in Africa/Lagos. */

import type { AccentColor } from "@/features/destinations/types"
import type { SalaryAccountStatus, SalarySchedule, NextAction } from "@/features/salary-account/types"
import type { ExecutionSummary } from "@/features/splits/types"
import type { TransactionListItem } from "@/features/transactions/types"

export const PERIOD_KEYS = ["this_month", "last_month", "last_3_months", "year_to_date", "custom"] as const
export type PeriodKey = (typeof PERIOD_KEYS)[number]

/** The chosen period, as kept in the URL. `from`/`to` only for custom. */
export type DashboardPeriodQuery = { key: PeriodKey; from?: string; to?: string }

export type DashboardPeriod = { key: PeriodKey; from: string; to: string; label: string; timezone: string }

export type DashboardSalaryAccount = {
  status: SalaryAccountStatus
  account_name: string | null
  account_number: string | null
  bank_name: string | null
  is_test: boolean
  share_text: string | null
  next_action: NextAction | null
}

export type DashboardBalances = {
  /** Null until the account is active. */
  salary_account_minor: number | null
  unallocated_salary_minor: number
  wallets_total_minor: number
  pending_outgoing_minor: number
}

export type PeriodTotals = {
  salary_received_minor: number
  salary_received_count: number
  allocated_to_wallets_minor: number
  transferred_to_beneficiaries_minor: number
  total_allocated_minor: number
  moved_back_from_wallets_minor: number
  returned_to_salary_minor: number
  fees_charged_minor: number
  /** What the wallets still hold of this period's allocations (moved-back money counts as salary). */
  kept_in_wallets_minor: number
  /** The period's salary that went to no wallet or beneficiary. */
  salary_remaining_minor: number
}

export type DashboardRunNow = {
  allowed: boolean
  reason_code: string | null
  message: string | null
  unallocated_minor: number
}

export type DashboardWallet = {
  id: string
  name: string
  category: string
  accent_color?: AccentColor | null
  balance_minor: number
  target_amount_minor: number | null
  progress_percent: number | null
}

export type MonthlyFlow = {
  /** "YYYY-MM" (or a date in that month). */
  month: string
  salary_received_minor: number
  to_wallets_minor: number
  to_beneficiaries_minor: number
}

export type AttentionCode =
  | "SALARY_ACCOUNT_NOT_READY"
  | "SALARY_DAY_NOT_SET"
  | "NO_ACTIVE_RULES"
  | "UNALLOCATED_SALARY"
  | "FAILED_TRANSFERS_RECENT"
  | "SALARY_AWAITED"
  | (string & {})

export type AttentionItem = {
  code: AttentionCode
  message: string
  count: number | null
  amount_minor: number | null
  link: { kind: string; id: string | null } | null
}

export type DashboardSummary = {
  as_of: string
  period: DashboardPeriod
  salary_account: DashboardSalaryAccount
  balances: DashboardBalances
  period_totals: PeriodTotals
  salary_in_confirmation: { count: number; amount_minor: number }
  schedule: SalarySchedule
  run_now: DashboardRunNow
  last_execution: ExecutionSummary | null
  recent_splits: ExecutionSummary[]
  wallets: DashboardWallet[]
  recent_transactions: TransactionListItem[]
  monthly_flow: MonthlyFlow[]
  attention: AttentionItem[]
}
