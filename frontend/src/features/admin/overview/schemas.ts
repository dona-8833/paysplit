import type { PayinRunSummary } from "../payins/schemas"

export type AdminEnvironment = { payments_provider: string; mode: string; label: string }

export type AdminOverview = {
  as_of: string
  environment: AdminEnvironment
  users: {
    total: number
    verified: number
    unverified: number
    closed: number
    by_kyc_status: Record<string, number>
    email_unverified: number
  }
  salary: {
    confirmed_total_minor: number
    confirmed_count: number
    /** How many customers have had at least one confirmed salary payment. */
    confirmed_users?: number
    admin_test_payins_total_minor: number
    admin_test_payins_count: number
    last_confirmed_at: string | null
  }
  payins: { eligible_users: number; open_runs: number; runs_last_7_days: number }
  recent_payin_runs: PayinRunSummary[]
}
