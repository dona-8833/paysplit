/** Types for /salary-account and /me/salary-schedule (FR-07, FR-08). */

export type SalaryAccountStatus = "not_requested" | "pending" | "active" | "failed" | "suspended" | "closed"

export type RequiredField = {
  key: string
  label: string
  type: string
  required: boolean
  pattern?: string | null
  sensitive: boolean
}

/** RETRY, COMPLETE_PROFILE, CONTACT_SUPPORT, WAIT or REQUEST_ACCOUNT; the server may add more. */
export type NextActionCode =
  "RETRY" | "COMPLETE_PROFILE" | "CONTACT_SUPPORT" | "WAIT" | "REQUEST_ACCOUNT" | (string & {})

export type NextAction = { code: NextActionCode; message: string | null }

export type CycleStatus = "upcoming" | "awaited" | "received"

export type SalarySchedule = {
  expected_salary_day: number | null
  /** From the setup checklist; what the customer said, not what arrived. */
  employer_name: string | null
  /** Kobo. */
  monthly_salary_minor: number | null
  /** Calendar dates, "YYYY-MM-DD". Always estimates. */
  next_expected_salary_date: string | null
  next_expected_split_date: string | null
  cycle_status: CycleStatus | null
  is_estimate: true
  /** What changing the day does to this month's split, in the server's words (FR-25). */
  impact_note: string | null
}

export type SalaryAccount = {
  status: SalaryAccountStatus
  account_name: string | null
  account_number: string | null
  bank_name: string | null
  required_fields: RequiredField[]
  next_action: NextAction | null
  requested_at: string | null
  provisioned_at: string | null
  share_text: string | null
  /** A provider test-mode account (Paystack test mode): no real money can be paid into it. */
  is_test: boolean
  /** Money in the account, in kobo, from PaySplit's ledger. Null until the account is active. */
  balance_minor: number | null
  schedule: SalarySchedule
}

export const EMPTY_SCHEDULE: SalarySchedule = {
  expected_salary_day: null,
  employer_name: null,
  monthly_salary_minor: null,
  next_expected_salary_date: null,
  next_expected_split_date: null,
  cycle_status: null,
  is_estimate: true,
  impact_note: null,
}

const CYCLE_STATUSES: readonly string[] = ["upcoming", "awaited", "received"]

function str(value: unknown) {
  return typeof value === "string" && value ? value : null
}

export function toSchedule(raw: Record<string, unknown> | null | undefined): SalarySchedule {
  if (!raw) return EMPTY_SCHEDULE
  const day = raw.expected_salary_day
  const cycle = str(raw.cycle_status)
  return {
    expected_salary_day: typeof day === "number" ? day : null,
    employer_name: str(raw.employer_name),
    monthly_salary_minor: typeof raw.monthly_salary_minor === "number" ? raw.monthly_salary_minor : null,
    next_expected_salary_date: str(raw.next_expected_salary_date),
    next_expected_split_date: str(raw.next_expected_split_date),
    cycle_status: cycle && CYCLE_STATUSES.includes(cycle) ? (cycle as CycleStatus) : null,
    is_estimate: true,
    impact_note: str(raw.impact_note),
  }
}

/**
 * Accepts the documented shape ({..., schedule: {...}}) and the backend's current one, which puts
 * the schedule fields on the account itself.
 */
export function toSalaryAccount(raw: Record<string, unknown>): SalaryAccount {
  const schedule = raw.schedule && typeof raw.schedule === "object" ? (raw.schedule as Record<string, unknown>) : raw
  const next = raw.next_action as Record<string, unknown> | null | undefined
  return {
    status: (str(raw.status) ?? "not_requested") as SalaryAccountStatus,
    account_name: str(raw.account_name),
    account_number: str(raw.account_number),
    bank_name: str(raw.bank_name),
    required_fields: Array.isArray(raw.required_fields) ? (raw.required_fields as RequiredField[]) : [],
    next_action: next && typeof next.code === "string" ? { code: next.code, message: str(next.message) } : null,
    requested_at: str(raw.requested_at),
    provisioned_at: str(raw.provisioned_at),
    share_text: str(raw.share_text),
    is_test: raw.is_test === true,
    balance_minor: typeof raw.balance_minor === "number" ? raw.balance_minor : null,
    schedule: toSchedule(schedule),
  }
}

/** "Please pay my salary into: Account name …, Account number …, Bank …", or null until it's active. */
export function shareText(account: Pick<SalaryAccount, "account_name" | "account_number" | "bank_name">) {
  const { account_name: name, account_number: number, bank_name: bank } = account
  if (!name || !number || !bank) return null
  return `Please pay my salary into: Account name ${name}, Account number ${number}, Bank ${bank}`
}

/** The server's explanation of a failed account, or a generic one. */
export function failedMessage(account: Pick<SalaryAccount, "next_action">) {
  return account.next_action?.message ?? "Something went wrong while opening your account."
}
