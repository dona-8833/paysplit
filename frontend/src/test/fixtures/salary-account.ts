import { EMPTY_SCHEDULE, type SalaryAccount, type SalarySchedule } from "@/features/salary-account/types"

export function makeSchedule(overrides: Partial<SalarySchedule> = {}): SalarySchedule {
  return {
    ...EMPTY_SCHEDULE,
    expected_salary_day: 28,
    next_expected_salary_date: "2026-12-28",
    next_expected_split_date: "2026-12-28",
    cycle_status: "upcoming",
    ...overrides,
  }
}

/** An active account by default, in the documented response shape. */
export function makeSalaryAccount(overrides: Partial<SalaryAccount> = {}): SalaryAccount {
  return {
    status: "active",
    account_name: "Ada Obi",
    account_number: "0123456789",
    bank_name: "PaySplit Bank",
    required_fields: [],
    next_action: null,
    requested_at: "2026-12-01T09:00:00Z",
    provisioned_at: "2026-12-01T09:02:00Z",
    share_text: null,
    is_test: false,
    balance_minor: 0,
    schedule: makeSchedule(),
    ...overrides,
  }
}
