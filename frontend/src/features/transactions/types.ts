/** Types for /transactions (FR-22, FR-23). Money is integer kobo; timestamps are ISO UTC. */

export const TRANSACTION_TYPES = [
  "salary_credit",
  "wallet_allocation",
  "beneficiary_transfer",
  "wallet_to_salary",
  "transfer_reversal",
  "fee",
  "refund",
] as const
export type TransactionType = (typeof TRANSACTION_TYPES)[number]

export type Direction = "in" | "out" | "internal"

export const DISPLAY_STATUSES = ["successful", "pending", "retrying", "failed", "reversed"] as const
export type DisplayStatus = (typeof DISPLAY_STATUSES)[number]

export type TransactionListItem = {
  id: string
  reference: string
  type: TransactionType | (string & {})
  type_label: string
  direction: Direction
  description: string
  category: string | null
  source_label: string | null
  destination_label: string | null
  amount_minor: number
  fee_minor: number
  currency: string
  status: string
  display_status: DisplayStatus
  status_label: string
  /** The bank hasn't confirmed the outcome yet: shown as waiting, never as failed. */
  is_uncertain: boolean
  created_at: string
  completed_at: string | null
  receipt_available: boolean
  is_test: boolean
}

/** One page of history; `total` counts every transaction matching the filters. */
export type TransactionPage = { items: TransactionListItem[]; next_cursor: string | null; total: number }

export type PartyKind = "salary_account" | "wallet" | "beneficiary" | "external" | (string & {})

export type TransactionSource = { kind: PartyKind; id: string | null; label: string; masked_account: string | null }

export type TransactionDestination = TransactionSource & {
  category: string | null
  bank_name: string | null
  archived: boolean
}

export type TransactionSplit = {
  execution_id: string
  execution_reference: string
  allocation_id: string | null
  rule_id: string | null
  rule_name: string | null
  rule_deleted: boolean
  trigger: "automatic" | "manual" | (string & {})
}

export type SalaryPaymentInfo = { id: string; sender_name: string | null; narration: string | null; confirmed_at: string | null }

export type RelatedTransaction = { id: string; reference: string; type: string; status: string }

export type StatusDetail = { label: string; message: string | null; next_step: string | null }

export type TimelineEvent = { at: string; label: string }

export type TransactionDetail = TransactionListItem & {
  total_minor: number
  source: TransactionSource | null
  destination: TransactionDestination | null
  split: TransactionSplit | null
  salary_payment: SalaryPaymentInfo | null
  provider_reference: string | null
  related_transaction: RelatedTransaction | null
  status_detail: StatusDetail | null
  timeline: TimelineEvent[]
}

export type ReceiptData = {
  receipt_number: string
  title: string
  reference: string
  type_label: string
  amount_minor: number
  fee_minor: number
  total_minor: number
  currency: string
  status_label: string
  date_time: string
  source: { label: string; masked_account: string | null }
  destination: { label: string; masked_account: string | null; bank_name: string | null }
  provider_reference: string | null
  split_reference: string | null
  rule_name: string | null
  issuer: { name: string; support_email: string | null }
  generated_at: string
  is_test: boolean
}

/** History filters, as kept in the URL. Dates are "YYYY-MM-DD" (Africa/Lagos days). */
export type TransactionFilters = {
  type: TransactionType[]
  status: DisplayStatus[]
  wallet_id: string | null
  beneficiary_id: string | null
  from: string | null
  to: string | null
  q: string | null
}

export const NO_FILTERS: TransactionFilters = {
  type: [],
  status: [],
  wallet_id: null,
  beneficiary_id: null,
  from: null,
  to: null,
  q: null,
}

/** Statement account: the salary account or one wallet. */
export type StatementAccount = "salary" | `wallet:${string}`
export type StatementFormat = "csv" | "pdf"

// --- Trace (FR-27): how a transaction came about, from salary to ledger ---

export type TraceSalaryPayment = { id: string; reference: string; amount_minor: number; confirmed_at: string | null; pay_cycle: string | null }

export type TraceExecution = {
  id: string
  reference: string
  trigger: string
  pay_cycle: string | null
  status: string
  executed_at: string
}

export type TraceAllocation = {
  id: string
  position: number
  status: string
  reason_code: string | null
  reason_message: string | null
  requested_minor: number
  actual_minor: number
  available_before_minor: number
}

/** The rule as it was when the split ran (a later edit doesn't change this). */
export type TraceRule = {
  id: string | null
  name: string
  version: number | null
  method: "percentage" | "fixed"
  value: number
  priority: number
  deleted: boolean
}

export type TraceAttempt = { attempt: number; kind: string; at: string; label: string }

export type TraceLedgerLine = {
  journal_kind: string
  label: string
  posted_at: string
  amount_minor: number
  from_label: string
  to_label: string
}

/** GET /transactions/{id}/trace. */
export type TransactionTrace = {
  transaction: { id: string; reference: string; type: string; type_label: string; status: string; display_status: string }
  salary_payments: TraceSalaryPayment[]
  execution: TraceExecution | null
  allocation: TraceAllocation | null
  rule: TraceRule | null
  payout: { reference: string; attempts: TraceAttempt[] } | null
  ledger: TraceLedgerLine[]
  related_transaction: { id: string; reference: string; type: string; status: string } | null
  executions_fed: { id: string; reference: string; status: string }[]
}
