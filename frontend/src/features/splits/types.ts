/** Types for /splits (FR-18 to FR-20): executions, Run Now and history. Money is integer kobo. */

import type { RuleDestination, RuleMethod } from "@/features/split-rules/types"

export type ExecutionStatus = "processing" | "pending" | "successful" | "partially_completed" | "failed"
export type ExecutionFilter = "all" | ExecutionStatus
export type AllocationStatus = "successful" | "pending" | "failed" | "skipped"

export type RunNowAllowance = { allowed: boolean; reason_code: string | null; message: string | null }

export type ExecutionSummary = {
  id: string
  reference: string
  trigger: "automatic" | "manual" | "admin"
  executed_at: string
  pay_cycle: string | null
  salary_amount_minor: number
  available_minor: number
  allocated_wallets_minor: number
  transferred_beneficiaries_minor: number
  pending_minor: number
  remaining_minor: number
  status: ExecutionStatus
}

/** A confirmed salary payment that no split has used, and why (FR-28). */
export type UnallocatedPayment = {
  id: string
  amount_minor: number
  confirmed_at: string | null
  pay_cycle: string | null
  reason_code: "CYCLE_ALREADY_SPLIT" | "NOT_ELIGIBLE" | "NO_ACTIVE_RULES" | (string & {})
  message: string
}

export type SplitsOverview = {
  /** What's in the salary account, and what the active rules would take from it now. */
  salary_balance_minor?: number
  required_minor?: number
  unallocated_minor: number
  unallocated_payment_count: number
  unallocated_payments: UnallocatedPayment[]
  run_now: RunNowAllowance
  last_execution: ExecutionSummary | null
  next_expected_split_date: string | null
}

export type SourcePayment = { id: string; amount_minor: number; confirmed_at: string }

export type PreviewAllocation = {
  position: number
  rule_id: string
  rule_name: string
  destination: RuleDestination
  method: RuleMethod
  /** Kobo for fixed rules, basis points for percentages. */
  value: number
  priority: number
  requested_minor: number
  expected_outcome: "allocate" | "transfer" | "skip"
  reason_code: string | null
  reason_message: string | null
}

export type RunNowPreview = {
  source_payments: SourcePayment[]
  base_minor: number
  available_minor: number
  allocations: PreviewAllocation[]
  /** What the rules that fit will move. A rule that doesn't fit is skipped (INSUFFICIENT_FUNDS on its
   * allocation) and the others still run, so `shortfall_minor` is always 0. */
  required_minor?: number
  shortfall_minor?: number
  expected_allocated_minor: number
  expected_remaining_minor: number
  preview_token: string
  expires_at: string
}

export type AllocationTransaction = {
  id: string
  reference: string
  status: string
  provider_reference_masked: string | null
  receipt_available: boolean
}

export type ExecutionAllocation = {
  id: string
  position: number
  priority: number
  rule_id: string | null
  rule_name: string
  rule_deleted: boolean
  destination: RuleDestination
  method: RuleMethod
  value: number
  requested_minor: number
  actual_minor: number
  available_before_minor: number
  status: AllocationStatus
  reason_code: string | null
  reason_message: string | null
  transaction: AllocationTransaction | null
  updated_at: string
}

export type ExecutionDetail = ExecutionSummary & {
  source_payments: SourcePayment[]
  allocations: ExecutionAllocation[]
}

export const EXECUTION_FILTERS: { value: ExecutionFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "successful", label: "Successful" },
  { value: "partially_completed", label: "Partially completed" },
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
]

type Raw = Record<string, unknown>

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

export function toOverview(raw: Raw): SplitsOverview {
  const runNow = (raw.run_now ?? {}) as Raw
  return {
    unallocated_minor: typeof raw.unallocated_minor === "number" ? raw.unallocated_minor : 0,
    unallocated_payment_count: typeof raw.unallocated_payment_count === "number" ? raw.unallocated_payment_count : 0,
    unallocated_payments: list<UnallocatedPayment>(raw.unallocated_payments),
    run_now: {
      allowed: runNow.allowed === true,
      reason_code: typeof runNow.reason_code === "string" ? runNow.reason_code : null,
      message: typeof runNow.message === "string" ? runNow.message : null,
    },
    last_execution: (raw.last_execution as ExecutionSummary | null | undefined) ?? null,
    next_expected_split_date: typeof raw.next_expected_split_date === "string" ? raw.next_expected_split_date : null,
  }
}

export function toPreview(raw: Raw): RunNowPreview {
  return {
    ...(raw as unknown as RunNowPreview),
    source_payments: list<SourcePayment>(raw.source_payments),
    allocations: [...list<PreviewAllocation>(raw.allocations)].sort((a, b) => a.position - b.position),
  }
}

export function toExecutionDetail(raw: Raw): ExecutionDetail {
  return {
    ...(raw as unknown as ExecutionDetail),
    source_payments: list<SourcePayment>(raw.source_payments),
    allocations: [...list<ExecutionAllocation>(raw.allocations)].sort((a, b) => a.position - b.position),
  }
}
