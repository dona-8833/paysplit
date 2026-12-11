/**
 * Admin API contract (UI only for now: the backend has no admin routes yet).
 *
 * Every endpoint is under /admin and answers 403 ADMIN_ONLY to anyone without an admin role.
 * Lists are page-numbered: `?page=1&page_size=10`, returning `{ items, total, page, page_size }`.
 * Account and ID numbers arrive masked; the admin UI never asks for full values.
 */

export type Page<T> = { items: T[]; total: number; page: number; page_size: number }

/** GET /admin/me: the signed-in admin. 403 ADMIN_ONLY for a regular account. */
export type AdminMe = {
  id: string
  first_name: string
  last_name: string
  email: string
  phone_masked: string | null
  role: string
  role_label: string
  created_at: string
  password_updated_at: string | null
}

/** GET /admin/overview. `test_mode` is true outside production (enables "Pay salary"). */
export type AdminOverview = {
  total_users: number
  verified_users: number
  pending_verification: number
  verification_rate_percent: number
  salary_paid_minor: number
  salary_paid_user_count: number
  test_mode: boolean
}

export type KycState = "verified" | "pending" | "unverified" | "rejected" | (string & {})
export type KycFilter = "all" | "verified" | "unverified"

/** GET /admin/users?q&kyc&page&page_size */
export type AdminUserRow = {
  id: string
  first_name: string
  last_name: string
  email: string
  country: string | null
  joined_at: string
  status: "active" | "disabled" | "closing" | "closed" | (string & {})
  kyc_status: KycState
  /** e.g. "BVN + Biometrics ID"; null until a check was submitted. */
  kyc_method: string | null
  salary_account: { bank_name: string; account_masked: string } | null
  total_paid_minor: number
  /** Day of the month salary is expected, 1–31. */
  pay_day: number | null
  salary_amount_minor: number | null
  /** Salary for the current pay cycle has arrived. */
  paid_this_cycle: boolean
}

/** GET /admin/salary-payments?q&page&page_size */
export type AdminSalaryPayment = {
  id: string
  reference: string
  user: { id: string; name: string; email: string }
  status: string
  display_status: string
  amount_minor: number
  confirmed_at: string | null
}

/** GET /admin/users/{id} */
export type AdminUserDetail = {
  id: string
  first_name: string
  last_name: string
  email: string
  country: string | null
  joined_at: string
  kyc_status: KycState
  status: AdminUserRow["status"]
  stats: {
    wallets: number
    wallets_balance_minor: number
    beneficiaries: number
    beneficiary_categories: number
    active_split_rules: number
    expected_salary_day: number | null
  }
}

export type ActivityKind = "wallet" | "beneficiary" | "salary" | "other"
export type TransactionFilter = "all" | "wallet" | "beneficiary"

/** GET /admin/users/{id}/transactions?kind&q&page&page_size */
export type AdminUserTransaction = {
  id: string
  reference: string
  description: string
  kind: ActivityKind
  direction: "in" | "out" | "internal"
  category: string | null
  created_at: string
  status: string
  display_status: string
  is_uncertain: boolean
  amount_minor: number
}

export type RuleFilter = "all" | "active" | "paused"

/** GET /admin/users/{id}/split-rules?status&q&page&page_size */
export type AdminSplitRule = {
  id: string
  name: string
  destination_label: string
  method: "fixed" | "percentage"
  /** Kobo for fixed; basis points for percentage (1500 = 15%). */
  value: number
  status: string
  created_at: string
  allocated_this_month_minor: number
}

/** GET /admin/users/{id}/wallets */
export type AdminWallet = {
  id: string
  name: string
  category: string
  balance_minor: number
  target_amount_minor: number | null
  progress_percent: number | null
  created_at: string
}

export type WalletActivityFilter = "all" | "in" | "out"

/** GET /admin/users/{id}/wallet-activity?direction&q&page&page_size */
export type AdminWalletActivity = {
  id: string
  reference: string
  description: string
  category: string | null
  direction: "in" | "out"
  created_at: string
  status: string
  display_status: string
  is_uncertain: boolean
  amount_minor: number
}

export type BeneficiaryFilter = "all" | "active" | "paused"

/** GET /admin/users/{id}/beneficiaries?status&q&page&page_size */
export type AdminBeneficiary = {
  id: string
  name: string
  bank_name: string
  account_masked: string
  category: string
  next_split_date: string | null
  status: "active" | "paused" | (string & {})
}

export type KycCheck = {
  key: string
  label: string
  status: "approved" | "pending" | "rejected" | "not_started" | (string & {})
  submitted_at: string | null
  reviewed_by: string | null
}

/** GET /admin/users/{id}/profile */
export type AdminUserProfile = {
  salary_account: { account_masked: string; account_name: string; bank_name: string } | null
  salary_amount_minor: number | null
  phone_masked: string | null
  government_id_masked: string | null
  kyc_checks: KycCheck[]
}

/** POST /admin/users/{id}/test-salary-credits (test mode only; Idempotency-Key required). */
export type TestSalaryCreditResult = { id: string; reference: string; amount_minor: number; status: string }
