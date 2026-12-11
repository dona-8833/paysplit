/** Types for /wallets, /beneficiaries and /banks (FR-09 to FR-13). All money is integer kobo. */

export const WALLET_CATEGORIES = [
  { value: "savings", label: "Savings" },
  { value: "emergency", label: "Emergency" },
  { value: "rent", label: "Rent" },
  { value: "bills", label: "Bills" },
  { value: "education", label: "Education" },
  { value: "travel", label: "Travel" },
  { value: "investment", label: "Investment" },
  { value: "other", label: "Other" },
] as const
export type WalletCategory = (typeof WALLET_CATEGORIES)[number]["value"]

export const BENEFICIARY_CATEGORIES = [
  { value: "family", label: "Family" },
  { value: "personal", label: "Personal" },
  { value: "rent", label: "Rent" },
  { value: "utilities", label: "Utilities" },
  { value: "education", label: "Education" },
  { value: "bills", label: "Bills" },
  { value: "other", label: "Other" },
] as const
export type BeneficiaryCategory = (typeof BENEFICIARY_CATEGORIES)[number]["value"]

/** The rule that feeds a destination. Its amount and readiness come from GET /split-rules/{id}. */
export type LinkedRule = {
  id: string
  name: string
  method: "percentage" | "fixed"
  value: number
  priority: number
  status: string
}

export type WalletSummary = {
  id: string
  name: string
  category: string
  target_amount_minor: number | null
  available_balance_minor: number
  progress_percent: number | null
  linked_rule: LinkedRule | null
  archived_at: string | null
  created_at?: string | null
}

export type MoveAllowance = { allowed: boolean; reason_code: string | null; message: string | null }

export type WalletDetail = WalletSummary & {
  description: string | null
  currency: string
  pending_minor: number
  total_allocated_minor: number
  total_moved_to_salary_minor: number
  can_move_to_salary: MoveAllowance
  created_at: string | null
}

export type WalletInput = {
  name: string
  category: string
  target_amount_minor?: number | null
  description?: string | null
}

export type Page<T> = { items: T[]; next_cursor: string | null }

export type WalletActivity = {
  /** The ledger journal's id, not a transaction id. */
  id: string
  /** The transaction to open for details; null when the posting has none. */
  transaction_id?: string | null
  reference: string
  type: string
  status: string
  display_status?: string
  is_uncertain?: boolean
  amount_minor: number
  direction: "in" | "out"
  description: string | null
  created_at: string
}

export type MoveQuote = {
  source: { wallet_id: string; name: string }
  destination: { account_name: string; account_number_masked: string; bank_name: string }
  amount_minor: number
  fee_minor: number
  total_debit_minor: number
  available_balance_minor: number
  allowed: boolean
  reason_code: string | null
}

export type MoveResult = {
  transaction: { id: string; reference: string; status: string; amount_minor: number; created_at: string }
  wallet_balance_minor: number
  salary_balance_minor: number
}

export type Bank = { code: string; name: string }

export type ResolveResult =
  | { account_name: string; lookup_token: string; expires_at: string; lookup_supported?: true }
  | { account_name: null; lookup_supported: false }

export type BeneficiarySummary = {
  id: string
  name: string
  category: string
  bank_name: string
  account_number_masked: string
  account_name: string | null
  verified: boolean
  linked_rule: LinkedRule | null
}

export type BeneficiaryDetail = BeneficiarySummary & {
  bank_code: string
  narration: string | null
  created_at: string
  archived_at: string | null
  /** PATCH only: whether the change moves future split transfers to another account. */
  details?: { rule_affected?: boolean } | null
}

export type BeneficiaryInput = {
  name: string
  category: string
  bank_code: string
  account_number: string
  narration?: string | null
  lookup_token?: string | null
}

export type BeneficiaryPatch = Partial<BeneficiaryInput>

export type Transfer = {
  id: string
  reference: string
  status: string
  /** What to show; older servers leave it out, and status is used instead. */
  display_status?: string
  /** An unconfirmed transfer shows as waiting, never as failed. */
  is_uncertain?: boolean
  amount_minor: number
  created_at: string
  receipt_available: boolean
}

type Raw = Record<string, unknown>

const num = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback)
const str = (value: unknown) => (typeof value === "string" && value ? value : null)

/** Fills fields the backend doesn't send yet with safe defaults (zero totals, allowed moves). */
export function toWalletDetail(raw: Raw): WalletDetail {
  const allowance = (raw.can_move_to_salary ?? {}) as Raw
  return {
    ...(raw as unknown as WalletSummary),
    linked_rule: (raw.linked_rule as LinkedRule | null | undefined) ?? null,
    description: str(raw.description),
    currency: str(raw.currency) ?? "NGN",
    pending_minor: num(raw.pending_minor),
    total_allocated_minor: num(raw.total_allocated_minor),
    total_moved_to_salary_minor: num(raw.total_moved_to_salary_minor),
    can_move_to_salary: {
      allowed: allowance.allowed !== false,
      reason_code: str(allowance.reason_code),
      message: str(allowance.message),
    },
    created_at: str(raw.created_at),
  }
}

export function toBeneficiary<T extends BeneficiarySummary>(raw: Raw): T {
  return { ...(raw as unknown as T), linked_rule: (raw.linked_rule as LinkedRule | null | undefined) ?? null }
}

export function categoryLabel(value: string, kind: "wallet" | "beneficiary" = "wallet") {
  const list: readonly { value: string; label: string }[] = kind === "wallet" ? WALLET_CATEGORIES : BENEFICIARY_CATEGORIES
  return list.find((entry) => entry.value === value)?.label ?? value.charAt(0).toUpperCase() + value.slice(1)
}
