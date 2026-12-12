import type { BadgeTone } from "@/components/common/StatusBadge"
import { categoryLabel } from "@/features/destinations/types"
import { formatMinorNaira, formatNairaWhole } from "@/lib/format"
import { formatBp, shareOfMinor } from "@/lib/percent"

import type { RuleDestination, RuleMethod, RuleStatus, RuleSummary } from "./types"

type RuleAmount = { method: RuleMethod; fixed_amount_minor: number | null; percentage_bp: number | null }

/** "₦50,000" or "12.5%" (kobo only when there are some). */
export function ruleValueText(rule: RuleAmount) {
  return rule.method === "percentage" ? formatBp(rule.percentage_bp ?? 0) : formatNairaWhole(rule.fixed_amount_minor ?? 0)
}

/** "₦50,000.00" or "12.5%" from a preview or execution allocation's single `value`. */
export function allocationValueText(method: RuleMethod, value: number) {
  return method === "percentage" ? formatBp(value) : formatMinorNaira(value)
}

export const METHOD_LABELS: Record<RuleMethod, string> = { fixed: "Fixed amount", percentage: "Percentage" }

/** What a rule asks for from a salary: fixed rules their amount, percentages their share (rounded down). */
export function requestedMinor(rule: RuleAmount, salaryMinor: number) {
  return rule.method === "percentage" ? shareOfMinor(salaryMinor, rule.percentage_bp ?? 0) : (rule.fixed_amount_minor ?? 0)
}

/** "Emergency Buffer (wallet)", "Mrs. Funke Adebayo (GTBank)", or "Mum · ******4857" without a bank. */
export function destinationText(destination: RuleDestination) {
  if (destination.type === "wallet") return `${destination.name} (wallet)`
  if (destination.bank_name) return `${destination.name} (${destination.bank_name})`
  return destination.masked_account ? `${destination.name} · ${destination.masked_account}` : destination.name
}

export function destinationCategory(destination: Pick<RuleDestination, "type" | "category">) {
  return categoryLabel(destination.category, destination.type)
}

/** Status badge for a rule. An active rule that can't run never looks plainly "Active". */
export function ruleBadge(rule: Pick<RuleSummary, "status" | "readiness">): { tone: BadgeTone; label: string } {
  const labels: Record<RuleStatus, string> = { draft: "Draft", active: "Active", paused: "Paused" }
  if (rule.status === "active" && !rule.readiness.can_execute) return { tone: "pending", label: "Active, not running" }
  return { tone: rule.status === "active" ? "success" : "neutral", label: labels[rule.status] }
}

/** "Not running yet: <first reason>", or null when the rule can run. */
export function notRunningText(rule: Pick<RuleSummary, "readiness">) {
  if (rule.readiness.can_execute) return null
  const reason = rule.readiness.reasons[0]?.message
  return reason ? `Not running yet: ${reason}` : "Not running yet"
}

export type AllocationSegment = { rule: RuleSummary; amount: number }

export type AllocationPlan = {
  /** Kobo. */
  allocated: number
  remainder: number
  /** Whole percent of salary allocated, rounded down. */
  percent: number
  /** Active rules in execution order, each capped so the total never passes the salary. */
  segments: AllocationSegment[]
}

/** What the active rules would take from a salary, in the order they run. Integers only. */
export function planAllocation(rules: RuleSummary[], salaryMinor: number): AllocationPlan {
  let left = salaryMinor
  const segments = rules
    .filter((rule) => rule.status === "active")
    .map((rule) => {
      const amount = Math.min(left, requestedMinor(rule, salaryMinor))
      left -= amount
      return { rule, amount }
    })
  const allocated = salaryMinor - left
  return {
    allocated,
    remainder: left,
    percent: salaryMinor > 0 ? Math.floor((allocated * 100) / salaryMinor) : 0,
    segments,
  }
}
