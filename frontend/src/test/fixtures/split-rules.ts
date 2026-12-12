import type { RuleDetail, RulesOverview, RuleSummary } from "@/features/split-rules/types"
import type { ExecutionDetail, ExecutionSummary, RunNowPreview, SplitsOverview } from "@/features/splits/types"

export function makeRule(overrides: Partial<RuleSummary> = {}): RuleSummary {
  return {
    id: "r1",
    name: "Trip savings",
    destination: { type: "wallet", id: "w1", name: "Dec Trip Fund", category: "travel", masked_account: null, archived: false },
    method: "percentage",
    fixed_amount_minor: null,
    percentage_bp: 1250,
    priority: 1,
    status: "active",
    readiness: { can_execute: true, reasons: [] },
    created_at: "2026-12-01T09:00:00Z",
    allocated_this_month_minor: 0,
    ...overrides,
  }
}

export function makeRuleDetail(overrides: Partial<RuleDetail> = {}): RuleDetail {
  return {
    ...makeRule(),
    version: 1,
    activated_at: "2026-12-01T09:05:00Z",
    paused_at: null,
    updated_at: "2026-12-01T09:05:00Z",
    warnings: [],
    ...overrides,
  }
}

export function makeRulesOverview(overrides: Partial<RulesOverview> = {}): RulesOverview {
  return {
    active_percentage_bp_total: 1250,
    active_fixed_total_minor: 0,
    last_salary_minor: 85_000_000,
    monthly_salary_minor: null,
    warnings: [],
    ...overrides,
  }
}

export function makeExecution(overrides: Partial<ExecutionSummary> = {}): ExecutionSummary {
  return {
    id: "e1",
    reference: "PS-SPL-1",
    trigger: "manual",
    executed_at: "2026-12-05T10:00:00Z",
    pay_cycle: "2026-12",
    salary_amount_minor: 85_000_000,
    available_minor: 85_000_000,
    allocated_wallets_minor: 10_625_000,
    transferred_beneficiaries_minor: 5_000_000,
    pending_minor: 0,
    remaining_minor: 69_375_000,
    status: "successful",
    ...overrides,
  }
}

export function makeExecutionDetail(overrides: Partial<ExecutionDetail> = {}): ExecutionDetail {
  const wallet = makeRule().destination
  const mum = { type: "beneficiary" as const, id: "b1", name: "Mum", category: "family", masked_account: "******4857", archived: false }
  return {
    ...makeExecution(),
    source_payments: [{ id: "p1", amount_minor: 85_000_000, confirmed_at: "2026-12-05T09:00:00Z" }],
    allocations: [
      {
        id: "a1",
        position: 1,
        priority: 1,
        rule_id: "r1",
        rule_name: "Trip savings",
        rule_deleted: false,
        destination: wallet,
        method: "percentage",
        value: 1250,
        requested_minor: 10_625_000,
        actual_minor: 10_625_000,
        available_before_minor: 85_000_000,
        status: "successful",
        reason_code: null,
        reason_message: null,
        transaction: { id: "t1", reference: "PS-T-1", status: "successful", provider_reference_masked: null, receipt_available: true },
        updated_at: "2026-12-05T10:00:00Z",
      },
      {
        id: "a2",
        position: 2,
        priority: 2,
        rule_id: "r2",
        rule_name: "Upkeep",
        rule_deleted: false,
        destination: mum,
        method: "fixed",
        value: 5_000_000,
        requested_minor: 5_000_000,
        actual_minor: 5_000_000,
        available_before_minor: 74_375_000,
        status: "pending",
        reason_code: null,
        reason_message: null,
        transaction: { id: "t2", reference: "PS-T-2", status: "processing", provider_reference_masked: "****9921", receipt_available: false },
        updated_at: "2026-12-05T10:00:00Z",
      },
      {
        id: "a3",
        position: 3,
        priority: 3,
        rule_id: null,
        rule_name: "Old rent rule",
        rule_deleted: true,
        destination: { ...mum, id: "b2", name: "Landlord", archived: true },
        method: "fixed",
        value: 90_000_000,
        requested_minor: 90_000_000,
        actual_minor: 0,
        available_before_minor: 69_375_000,
        status: "skipped",
        reason_code: "INSUFFICIENT_FUNDS",
        reason_message: "Not enough money left.",
        transaction: null,
        updated_at: "2026-12-05T10:00:00Z",
      },
    ],
    ...overrides,
  }
}

export function makeSplitsOverview(overrides: Partial<SplitsOverview> = {}): SplitsOverview {
  return {
    unallocated_minor: 85_000_000,
    unallocated_payment_count: 1,
    unallocated_payments: [],
    run_now: { allowed: true, reason_code: null, message: null },
    last_execution: null,
    next_expected_split_date: "2026-12-28",
    ...overrides,
  }
}

export function makePreview(overrides: Partial<RunNowPreview> = {}): RunNowPreview {
  const detail = makeExecutionDetail()
  return {
    source_payments: detail.source_payments,
    base_minor: 85_000_000,
    available_minor: 85_000_000,
    allocations: [
      {
        position: 1,
        rule_id: "r1",
        rule_name: "Trip savings",
        destination: detail.allocations[0].destination,
        method: "percentage",
        value: 1250,
        priority: 1,
        requested_minor: 10_625_000,
        expected_outcome: "allocate",
        reason_code: null,
        reason_message: null,
      },
      {
        position: 2,
        rule_id: "r3",
        rule_name: "Rent",
        destination: detail.allocations[2].destination,
        method: "fixed",
        value: 90_000_000,
        priority: 2,
        requested_minor: 90_000_000,
        expected_outcome: "skip",
        reason_code: "INSUFFICIENT_FUNDS",
        reason_message: "not enough salary left",
      },
    ],
    expected_allocated_minor: 10_625_000,
    expected_remaining_minor: 74_375_000,
    preview_token: "pv-1",
    expires_at: "2026-12-05T10:15:00Z",
    ...overrides,
  }
}
