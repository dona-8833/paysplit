import type { DashboardSummary } from "@/features/dashboard/types"

import { makeSchedule } from "./salary-account"
import { makeExecution } from "./split-rules"
import { makeTransaction } from "./transactions"

/** A new account: nothing received or split yet. */
export function makeEmptySummary(overrides: Partial<DashboardSummary> = {}): DashboardSummary {
  return {
    as_of: "2026-12-11T10:00:00Z",
    period: { key: "this_month", from: "2026-12-01", to: "2026-12-11", label: "1–11 Dec 2026", timezone: "Africa/Lagos" },
    salary_account: {
      status: "not_requested",
      account_name: null,
      account_number: null,
      bank_name: null,
      is_test: false,
      share_text: null,
      next_action: null,
    },
    balances: { salary_account_minor: null, unallocated_salary_minor: 0, wallets_total_minor: 0, pending_outgoing_minor: 0 },
    period_totals: {
      salary_received_minor: 0,
      salary_received_count: 0,
      allocated_to_wallets_minor: 0,
      transferred_to_beneficiaries_minor: 0,
      total_allocated_minor: 0,
      moved_back_from_wallets_minor: 0,
      returned_to_salary_minor: 0,
      fees_charged_minor: 0,
      kept_in_wallets_minor: 0,
      salary_remaining_minor: 0,
    },
    salary_in_confirmation: { count: 0, amount_minor: 0 },
    schedule: makeSchedule({ expected_salary_day: null, next_expected_salary_date: null, next_expected_split_date: null, cycle_status: null }),
    run_now: { allowed: false, reason_code: "NO_UNALLOCATED_FUNDS", message: null, unallocated_minor: 0 },
    last_execution: null,
    recent_splits: [],
    wallets: [],
    recent_transactions: [],
    monthly_flow: [],
    attention: [],
    ...overrides,
  }
}

/** A set-up account with a salary, a split and a transfer still on its way. */
export function makeSummary(overrides: Partial<DashboardSummary> = {}): DashboardSummary {
  const execution = makeExecution()
  return makeEmptySummary({
    salary_account: {
      status: "active",
      account_name: "Ada Obi",
      account_number: "0123456789",
      bank_name: "PaySplit Bank",
      is_test: true,
      share_text: "Please pay my salary into: Account name Ada Obi, Account number 0123456789, Bank PaySplit Bank",
      next_action: null,
    },
    balances: {
      salary_account_minor: 300_000_00,
      unallocated_salary_minor: 120_000_00,
      wallets_total_minor: 450_000_00,
      pending_outgoing_minor: 25_000_00,
    },
    period_totals: {
      salary_received_minor: 850_000_00,
      salary_received_count: 1,
      allocated_to_wallets_minor: 400_000_00,
      transferred_to_beneficiaries_minor: 100_000_00,
      total_allocated_minor: 500_000_00,
      moved_back_from_wallets_minor: 10_000_00,
      returned_to_salary_minor: 5_000_00,
      fees_charged_minor: 0,
      // 400,000 to wallets - 10,000 moved back; 850,000 - 390,000 - 100,000.
      kept_in_wallets_minor: 390_000_00,
      salary_remaining_minor: 360_000_00,
    },
    salary_in_confirmation: { count: 1, amount_minor: 50_000_00 },
    schedule: makeSchedule({ cycle_status: "awaited", next_expected_salary_date: "2026-12-28" }),
    run_now: { allowed: true, reason_code: null, message: null, unallocated_minor: 120_000_00 },
    last_execution: execution,
    recent_splits: [execution],
    wallets: [
      { id: "w1", name: "Rent", category: "rent", balance_minor: 300_000_00, target_amount_minor: 600_000_00, progress_percent: 50 },
      { id: "w2", name: "Emergency Buffer", category: "emergency", balance_minor: 150_000_00, target_amount_minor: null, progress_percent: null },
    ],
    recent_transactions: [makeTransaction()],
    monthly_flow: [
      { month: "2026-11", salary_received_minor: 850_000_00, to_wallets_minor: 400_000_00, to_beneficiaries_minor: 100_000_00 },
      { month: "2026-12", salary_received_minor: 850_000_00, to_wallets_minor: 400_000_00, to_beneficiaries_minor: 100_000_00 },
    ],
    attention: [
      { code: "SALARY_AWAITED", message: "Your November salary hasn't arrived yet.", count: null, amount_minor: null, link: { kind: "salary_account", id: null } },
      { code: "FAILED_TRANSFERS_RECENT", message: "1 transfer failed this week.", count: 1, amount_minor: 25_000_00, link: { kind: "failed_transfers", id: null } },
    ],
    ...overrides,
  })
}
