import { formatMinorNaira } from "@/lib/format"

import type { LinkedRule } from "./types"

// Dates here are formatted in UTC so a calendar day ("2026-12-23") isn't shifted.
const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" })

function parts(iso: string) {
  const date = new Date(iso)
  return { month: monthFormatter.format(date), day: date.getUTCDate(), year: date.getUTCFullYear() }
}

/** "Dec 23 2026", as on wallet cards. */
export function formatCreatedDate(iso: string) {
  const { month, day, year } = parts(iso)
  return `${month} ${day} ${year}`
}

/** "20%" or "₦75,000.00" (fixed values are kobo). */
export function formatRuleValue(rule: Pick<LinkedRule, "method" | "value">) {
  return rule.method === "percentage" ? `${rule.value}%` : formatMinorNaira(rule.value)
}

/** Progress shown on bars: 0 to 100. The label shows the real percentage, which may pass 100. */
export function barPercent(progress: number | null) {
  return progress === null ? null : Math.max(0, Math.min(100, Math.round(progress)))
}

/** Card tint by category. */
const CATEGORY_TINTS: Record<string, string> = {
  savings: "#eaffed",
  travel: "#eaffed",
  emergency: "#ffede8",
  investment: "#f0e5ff",
  rent: "#eaf6ff",
  bills: "#ffe9e9",
}

/** Tile icon by category: the design has artwork for travel and emergency wallets; others use the wallet tile. */
const CATEGORY_ICONS: Record<string, string> = {
  travel: "/images/destinations/wallet-vacation.svg",
  emergency: "/images/destinations/wallet-emergency.svg",
}

export function walletStyle(category: string) {
  return {
    tint: CATEGORY_TINTS[category] ?? "#eaf6ff",
    icon: CATEGORY_ICONS[category] ?? "/images/destinations/wallet-investment.svg",
  }
}

/** Where "Create split rule" goes: an existing rule opens in reconfigure mode instead (FR-09/12). */
export function ruleLink(type: "wallet" | "beneficiary", id: string, linkedRule: Pick<LinkedRule, "id"> | null) {
  return linkedRule
    ? `/split-rules?edit=${encodeURIComponent(linkedRule.id)}`
    : `/split-rules?create=${type}:${encodeURIComponent(id)}`
}

/** Whether a form submit came from "… and Create Split Rule" (its submitter's value). */
export function wantsRule(event: { nativeEvent: object } | undefined) {
  return (event?.nativeEvent as SubmitEvent | undefined)?.submitter?.getAttribute("value") === "rule"
}
