import type { BadgeTone } from "@/components/common/StatusBadge"
import type { RuleDestination, RuleMethod } from "@/features/split-rules/types"

/** /admin/payins (FR-32). Money is integer kobo. */

export type OverallStatus =
  | "awaiting_payment"
  | "payment_received"
  | "confirmed_split_starting"
  | "split_in_progress"
  | "transfers_pending"
  | "completed"
  | "partially_completed"
  | "split_failed"
  | "confirmed_not_split"
  | "expired"
  | "cancelled"
  | "failed"

export const OVERALL_STATUSES: { value: OverallStatus; label: string }[] = [
  { value: "awaiting_payment", label: "Awaiting payment" },
  { value: "payment_received", label: "Payment received" },
  { value: "confirmed_split_starting", label: "Confirmed, split starting" },
  { value: "split_in_progress", label: "Split in progress" },
  { value: "transfers_pending", label: "Transfers pending" },
  { value: "completed", label: "Completed" },
  { value: "partially_completed", label: "Partially completed" },
  { value: "split_failed", label: "Split failed" },
  { value: "confirmed_not_split", label: "Confirmed, not split" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" },
  { value: "failed", label: "Failed" },
]

/** Still moving: the run page polls while a run is in one of these. */
export const ACTIVE_STATUSES: ReadonlySet<string> = new Set([
  "awaiting_payment",
  "payment_received",
  "confirmed_split_starting",
  "split_in_progress",
  "transfers_pending",
])

export const isRunActive = (status: string) => ACTIVE_STATUSES.has(status)

/**
 * Badge style for a run, following statusPresentation's rules: only "completed" is a success,
 * partial completion is a warning, failures are danger, anything in progress is info (with a spinner)
 * and the other endings are neutral. The words always come from overall_status_label.
 */
export function runStatusTone(status: string): { tone: BadgeTone; spinning: boolean } {
  if (status === "completed") return { tone: "success", spinning: false }
  if (status === "partially_completed") return { tone: "attention", spinning: false }
  if (status === "split_failed" || status === "failed") return { tone: "danger", spinning: false }
  if (isRunActive(status)) return { tone: "info", spinning: true }
  return { tone: "neutral", spinning: false }
}

export type PersonRef = { id: string; full_name: string }

export type PayinMethod = "demo_bank" | "provider_api" | "transfer"

export const METHOD_LABELS: Record<string, string> = {
  demo_bank: "Paystack demo bank",
  provider_api: "Provider API",
  transfer: "Bank transfer",
}

export type PayinRunSummary = {
  id: string
  reference: string
  user: PersonRef
  admin: PersonRef
  method: PayinMethod
  amount_submitted_minor: number
  amount_confirmed_minor: number | null
  overall_status: OverallStatus
  overall_status_label: string
  created_at: string
  closed_at: string | null
}

export type PayinAllocation = {
  position: number
  priority: number
  rule_id: string | null
  rule_name: string
  rule_deleted: boolean
  destination: RuleDestination
  method: RuleMethod
  value: number
  requested_minor: number
  allocated_minor: number
  status: "successful" | "pending" | "failed" | "skipped"
  status_label: string
  reason_code: string | null
  reason_message: string | null
  transaction: { id: string; reference: string; status: string; display_status: string } | null
}

export type PayinRunDetail = PayinRunSummary & {
  environment: { payments_provider: string; mode: string; label: string }
  note: string | null
  status: string
  provider_reference: string | null
  /** Shown only in the instructions card; never copied anywhere else. */
  instructions: {
    bank_name: string
    account_name: string
    account_number: string
    amount_minor: number
    narration: string
    app_url: string
  } | null
  expires_at: string
  salary_payment: {
    id: string
    reference: string | null
    status: string
    amount_minor: number
    confirmed_at: string | null
    pay_cycle: string | null
    auto_split_skipped_reason: string | null
    skipped_message: string | null
  } | null
  split: {
    execution_id: string
    reference: string
    trigger: string
    status: string
    status_label: string
    base_minor: number
    available_minor: number
    allocations: PayinAllocation[]
    allocated_wallets_minor: number
    transferred_beneficiaries_minor: number
    pending_minor: number
    remaining_minor: number
  } | null
  timeline: { at: string; label: string }[]
  actions: { can_cancel: boolean; can_check_provider: boolean; check_available_at: string | null; can_split_now: boolean }
}

export type Readiness = { can_execute: boolean; reasons: { code: string; message: string }[] }

export type PayinReview = {
  user: { id: string; full_name: string; email: string }
  eligibility: { eligible: boolean; reason_code: string | null; reason: string | null }
  salary_account: { account_name: string; account_number_masked: string; bank_name: string; is_test: boolean }
  active_rules: {
    id: string
    name: string
    destination: { type: "wallet" | "beneficiary"; name: string; category: string; masked_account: string | null }
    method: RuleMethod
    fixed_amount_minor: number | null
    percentage_bp: number | null
    priority: number
    readiness: Readiness
  }[]
  warnings: { code: "CYCLE_ALREADY_SPLIT" | "NO_ACTIVE_RULES" | "RULES_NOT_READY" | (string & {}); message: string }[]
  method: PayinMethod
  limits: { min_minor: number; max_minor: number }
}

export type PayinPreview = {
  amount_minor: number
  allocations: {
    position: number
    rule_id: string
    rule_name: string
    destination: RuleDestination
    method: RuleMethod
    value: number
    priority: number
    requested_minor: number
    expected_outcome: "allocate" | "transfer" | "skip"
    reason_code: string | null
    reason_message: string | null
  }[]
  expected_allocated_minor: number
  expected_remaining_minor: number
  is_estimate: true
  note: string
}

export type PayinFilters = {
  status?: string
  user_id?: string
  admin_id?: string
  from?: string
  to?: string
  q?: string
}
