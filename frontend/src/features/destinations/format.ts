import { formatNaira, ordinal } from "@/lib/format"
import type { LinkedRule, Wallet } from "./data"

// Dates here are calendar days ("2026-12-23"), so format them in UTC to avoid shifting the day.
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

/** "Nov, 21 2025", as in "Last Modified". */
export function formatModifiedDate(iso: string) {
  const { month, day, year } = parts(iso)
  return `${month}, ${day} ${year}`
}

/** "Nov 25th", as in the beneficiaries' Next split column. */
export function formatNextSplit(iso: string) {
  const { month, day } = parts(iso)
  return `${month} ${ordinal(day)}`
}

/** "20%" or "₦75,000". */
export function formatRuleValue(rule: LinkedRule) {
  return rule.method === "percentage" ? `${rule.value}%` : formatNaira(rule.value)
}

/** "*****4857": only the last four digits are shown in lists. */
export function maskAccountNumber(accountNumber: string) {
  return `*****${accountNumber.slice(-4)}`
}

/** Card tint for each accent colour. */
const ACCENT_TINTS: Record<string, string> = {
  Green: "#eaffed",
  Orange: "#ffede8",
  Purple: "#f0e5ff",
  Blue: "#eaf6ff",
  Red: "#ffe9e9",
}

/** Tile icon by category: the design has artwork for vacation and emergency wallets; others use the wallet tile. */
const CATEGORY_ICONS: Record<string, string> = {
  Vacation: "/images/destinations/wallet-vacation.svg",
  Emergency: "/images/destinations/wallet-emergency.svg",
}

export function walletStyle(wallet: Pick<Wallet, "accent" | "category">) {
  return {
    tint: ACCENT_TINTS[wallet.accent] ?? ACCENT_TINTS.Blue,
    icon: CATEGORY_ICONS[wallet.category] ?? "/images/destinations/wallet-investment.svg",
  }
}
