import type { ExecutionDetail, ExecutionSummary } from "@/features/splits/types"

import type { Readiness } from "../payins/schemas"

/** /admin/users (FR-30, FR-31). Money is integer kobo. */

export type PayinEligibility = { eligible: boolean; reason_code: string | null; reason: string | null }

export type AdminUserRow = {
  id: string
  full_name: string
  email: string
  phone_masked: string | null
  verification: "verified" | "unverified"
  kyc_status: string
  kyc_status_label: string
  salary_account_status: string | null
  account_status: string
  created_at: string
  payin: PayinEligibility
  // Manage Users columns, worked out for the rows on the page.
  country_code?: string
  kyc_method_label?: string | null
  salary_account?: { bank_name: string; account_number_masked: string; currency: string } | null
  total_paid_minor?: number
  salary_day?: number | null
  monthly_salary_minor?: number | null
  /** This pay cycle's salary has arrived. */
  paid_this_cycle?: boolean
}

export type UserPage = { items: AdminUserRow[]; next_cursor: string | null; total_estimate?: number }

export type UserFilters = {
  q?: string
  verification?: string
  kyc_status?: string
  salary_account_status?: string
  payin_eligible?: string
  account_status?: string
  sort?: string
}

export type AdminUserDetail = {
  profile: {
    id: string
    first_name: string
    last_name: string
    email: string
    email_verified: boolean
    phone_masked: string | null
    country_code: string
    created_at: string
    account_status: string
    avatar_url?: string | null
    closure: { status?: string; requested_at?: string } | null
  }
  verification: {
    status: string
    kyc_status: string
    kyc_status_label: string
    id_type: string | null
    id_masked: string | null
    decided_at: string | null
    liveness_status: string | null
    identity_status?: string | null
    method_label?: string | null
    submitted_at?: string | null
  }
  salary_account: {
    status: string
    account_name: string
    account_number_masked: string
    bank_name: string
    is_test: boolean
    provisioned_at: string | null
    failure_code: string | null
  } | null
  balances: {
    salary_account_minor: number | null
    unallocated_salary_minor: number
    wallets_total_minor: number
    pending_outgoing_minor: number
  }
  counts: { wallets: number; beneficiaries: number; beneficiary_categories?: number; active_rules: number; salary_payments: number; executions: number }
  schedule: {
    expected_day?: number | null
    next_expected_date?: string | null
    label?: string | null
    monthly_salary_minor?: number | null
    cycle_status?: string | null
  } | null
  total_paid_minor?: number
  payin: PayinEligibility
  last_payin_run: { id: string; reference: string; overall_status: string; overall_status_label: string; created_at: string } | null
}

export type LinkedRule = { id: string; name: string; method: "fixed" | "percentage"; value: number; priority: number; status: string }

export type AdminWallet = {
  id: string
  name: string
  category: string
  category_label: string
  accent_color?: string | null
  target_amount_minor: number | null
  balance_minor: number
  pending_minor: number
  progress_percent: number | null
  archived_at: string | null
  created_at: string
  linked_rule: LinkedRule | null
}

export type AdminBeneficiary = {
  id: string
  name: string
  category: string
  category_label: string
  bank_name: string
  account_name: string
  account_number_masked: string
  verified: boolean
  archived_at: string | null
  created_at: string
  linked_rule: LinkedRule | null
}

export type AdminRule = {
  id: string
  name: string
  destination: { type: "wallet" | "beneficiary"; id: string; name: string; category: string; masked_account: string | null; archived: boolean }
  method: "fixed" | "percentage"
  fixed_amount_minor: number | null
  percentage_bp: number | null
  priority: number
  status: "draft" | "active" | "paused" | "deleted" | (string & {})
  deleted_at: string | null
  version: number
  readiness: Readiness
  last_execution: { execution_id: string; executed_at: string; status: string; reason_code: string | null } | null
  allocated_this_month_minor?: number
  created_at: string
  updated_at: string
}

export type AdminExecutionSummary = Omit<ExecutionSummary, "trigger"> & { trigger: "automatic" | "manual" | "admin" }

export type AdminExecutionDetail = Omit<ExecutionDetail, "trigger"> & {
  trigger: "automatic" | "manual" | "admin"
  payin_run: { id: string; reference: string; admin_name?: string } | null
}

export type CursorPage<T> = { items: T[]; next_cursor: string | null }

export const KYC_STATUSES = [
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "pending_review", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Declined" },
  { value: "expired", label: "Expired" },
]
export const SALARY_ACCOUNT_STATUSES = [
  { value: "none", label: "No account" },
  { value: "pending", label: "Pending" },
  { value: "active", label: "Active" },
  { value: "failed", label: "Failed" },
]
export const ACCOUNT_STATUSES = [
  { value: "active", label: "Active" },
  { value: "closing", label: "Closing" },
  { value: "closed", label: "Closed" },
  { value: "disabled", label: "Disabled" },
]
export const USER_SORTS = [
  { value: "-created_at", label: "Newest first" },
  { value: "created_at", label: "Oldest first" },
  { value: "name", label: "Name A–Z" },
]
