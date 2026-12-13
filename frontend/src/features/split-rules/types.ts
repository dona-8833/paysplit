/**
 * Types for /split-rules (FR-14 to FR-17). Money is integer kobo; percentages are basis points
 * (1250 = 12.5%).
 */

export type DestinationType = "wallet" | "beneficiary"
export type RuleMethod = "fixed" | "percentage"
export type RuleStatus = "draft" | "active" | "paused"
export type RuleFilter = "all" | RuleStatus

/** A code with the server's own wording, e.g. a readiness reason or a summary warning. */
export type Notice = { code: string; message: string }

export type RuleDestination = {
  type: DestinationType
  id: string
  name: string
  category: string
  /** Beneficiaries only, already masked by the server. */
  masked_account: string | null
  archived: boolean
  /** Beneficiaries only. */
  bank_name?: string | null
}

export type Readiness = { can_execute: boolean; reasons: Notice[] }

export type RuleSummary = {
  id: string
  name: string
  destination: RuleDestination
  method: RuleMethod
  fixed_amount_minor: number | null
  percentage_bp: number | null
  /** 1 runs first. */
  priority: number
  status: RuleStatus
  readiness: Readiness
  created_at: string
  /** Moved by this rule since the 1st of this month. */
  allocated_this_month_minor: number
}

export type RuleDetail = RuleSummary & {
  version: number
  activated_at: string | null
  paused_at: string | null
  updated_at: string
  warnings: Notice[]
}

export type RulesOverview = {
  active_percentage_bp_total: number
  active_fixed_total_minor: number
  last_salary_minor: number | null
  /** The monthly salary from setup: used for planning estimates only. Splits take percentages of the
   * confirmed salary that arrives. */
  monthly_salary_minor: number | null
  warnings: Notice[]
}

export type RuleExecutionStatus = "successful" | "pending" | "failed" | "skipped"

export type RuleExecution = {
  execution_id: string
  execution_reference: string
  executed_at: string
  requested_minor: number
  actual_minor: number
  status: RuleExecutionStatus
  reason_code: string | null
}

/** POST body. `value` is kobo for fixed rules and basis points for percentages. */
export type RuleInput = {
  name: string
  destination_type: DestinationType
  destination_id: string
  method: RuleMethod
  value: number
  priority: number
}

export type RulePatch = Partial<RuleInput>

export const RULE_FILTERS: { value: RuleFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
]

export const PRIORITIES = Array.from({ length: 10 }, (_, index) => String(index + 1))

type Raw = Record<string, unknown>

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

/** Defaults for fields an older server may leave out, so the UI never crashes on a missing list. */
export function toRule<T extends RuleSummary>(raw: Raw): T {
  const readiness = (raw.readiness ?? {}) as Raw
  return {
    ...(raw as unknown as T),
    fixed_amount_minor: typeof raw.fixed_amount_minor === "number" ? raw.fixed_amount_minor : null,
    percentage_bp: typeof raw.percentage_bp === "number" ? raw.percentage_bp : null,
    readiness: { can_execute: readiness.can_execute === true, reasons: list<Notice>(readiness.reasons) },
    allocated_this_month_minor: typeof raw.allocated_this_month_minor === "number" ? raw.allocated_this_month_minor : 0,
    ...("warnings" in raw || "version" in raw ? { warnings: list<Notice>(raw.warnings) } : {}),
  }
}

export function toRulesOverview(raw: Raw): RulesOverview {
  return {
    active_percentage_bp_total: typeof raw.active_percentage_bp_total === "number" ? raw.active_percentage_bp_total : 0,
    active_fixed_total_minor: typeof raw.active_fixed_total_minor === "number" ? raw.active_fixed_total_minor : 0,
    last_salary_minor: typeof raw.last_salary_minor === "number" ? raw.last_salary_minor : null,
    monthly_salary_minor: typeof raw.monthly_salary_minor === "number" ? raw.monthly_salary_minor : null,
    warnings: list<Notice>(raw.warnings),
  }
}
