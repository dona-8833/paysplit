/**
 * Salary split rules.
 * Placeholder data until the rules API exists; destinations refer to the wallets and
 * beneficiaries in the destinations store by id.
 */

export type RuleDestinationType = "wallet" | "beneficiary"
export type RuleMethod = "percentage" | "fixed"
export type RuleStatus = "active" | "paused"

export type SplitRule = {
  id: string
  name: string
  destinationType: RuleDestinationType
  destinationId: string
  method: RuleMethod
  /** Percent of salary, or a naira amount. */
  value: number
  /** 1 runs first. */
  priority: number
  status: RuleStatus
  /** ISO timestamp. */
  createdAt: string
}

/** The salary the split rules are planned against. */
export const MONTHLY_SALARY = 850_000

const CREATED = "2025-11-21T11:00:00.000Z" // Nov 21, 2025 12:00 PM in Lagos

export const INITIAL_RULES: SplitRule[] = [
  rule("mothers-allowance", "Mother's Monthly Allowance", "beneficiary", "funke-adebayo", "fixed", 50_000, 1),
  rule("emergency-fund", "Emergency Fund", "wallet", "emergency-buffer", "percentage", 10, 2),
  rule("december-trip", "December Trip Savings", "wallet", "dec-trip-fund", "percentage", 20, 3),
  rule("wealth-builder", "Wealth Builder", "wallet", "wealth-pocket", "percentage", 15, 4),
  rule("family-support", "Family Support", "beneficiary", "glory-adebayo", "fixed", 60_000, 5),
  rule("rent-contribution", "Rent Contribution", "beneficiary", "tunde-bakare", "fixed", 120_000, 6),
  rule("school-fees", "School Fees Support", "beneficiary", "amaka-okafor", "fixed", 45_000, 7, "paused"),
]

function rule(
  id: string,
  name: string,
  destinationType: RuleDestinationType,
  destinationId: string,
  method: RuleMethod,
  value: number,
  priority: number,
  status: RuleStatus = "active",
): SplitRule {
  return { id, name, destinationType, destinationId, method, value, priority, status, createdAt: CREATED }
}

/** Naira a rule moves each payday. */
export function monthlyAmount(rule: Pick<SplitRule, "method" | "value">, salary = MONTHLY_SALARY) {
  return rule.method === "percentage" ? Math.round((salary * rule.value) / 100) : rule.value
}

export type AllocationSummary = {
  allocated: number
  remainder: number
  /** Whole percent of salary allocated, rounded down. */
  percent: number
  /** Active rules in priority order with what each takes, capped so the total never exceeds salary. */
  segments: { rule: SplitRule; amount: number }[]
}

/** What the active rules take from the salary, in the order they run. */
export function summarise(rules: SplitRule[], salary = MONTHLY_SALARY): AllocationSummary {
  let left = salary
  const segments = [...rules]
    .filter((entry) => entry.status === "active")
    .sort((a, b) => a.priority - b.priority)
    .map((entry) => {
      const amount = Math.min(left, monthlyAmount(entry, salary))
      left -= amount
      return { rule: entry, amount }
    })
  const allocated = salary - left
  return { allocated, remainder: left, percent: salary ? Math.floor((allocated / salary) * 100) : 0, segments }
}
