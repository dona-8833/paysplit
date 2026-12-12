import type { AccentColor, LinkedRule } from "./types"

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

/** "Nov 25th", the next split day in the beneficiary list. */
export function formatOrdinalDay(iso: string) {
  const { month, day } = parts(iso)
  const tens = day % 100
  const suffix = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"
  return `${month} ${day}${suffix}`
}

/** "Nov, 21 2025", as in "Last Modified" on the linked rule. */
export function formatModifiedDate(iso: string, timeZone = "Africa/Lagos") {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const get = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(date)
  return `${get({ month: "short" })}, ${get({ day: "numeric" })} ${get({ year: "numeric" })}`
}

/** Progress shown on bars: 0 to 100. The label shows the real percentage, which may pass 100. */
export function barPercent(progress: number | null) {
  return progress === null ? null : Math.max(0, Math.min(100, Math.round(progress)))
}

/** Each accent: the card's tint, its tile colour and the tile artwork drawn in that colour. */
export const ACCENTS: Record<AccentColor, { tint: string; tile: string; icon: string | null }> = {
  green: { tint: "#eaffed", tile: "#0f9523", icon: "/images/destinations/wallet-vacation.svg" },
  orange: { tint: "#ffede8", tile: "#fc4f24", icon: "/images/destinations/wallet-emergency.svg" },
  purple: { tint: "#f0e5ff", tile: "#8a38f5", icon: "/images/destinations/wallet-investment.svg" },
  // No artwork in this colour: the tile is drawn with a white wallet glyph.
  blue: { tint: "#eaf6ff", tile: "#33a7f5", icon: null },
}

/** The colour a wallet has before one is chosen, by category (as in the design's cards). */
const CATEGORY_ACCENTS: Record<string, AccentColor> = {
  travel: "green",
  savings: "green",
  emergency: "orange",
  bills: "orange",
  investment: "purple",
  education: "purple",
  rent: "blue",
  other: "blue",
}

export function walletAccent(wallet: { category: string; accent_color?: AccentColor | null }): AccentColor {
  return wallet.accent_color ?? CATEGORY_ACCENTS[wallet.category] ?? "blue"
}

export function walletStyle(wallet: { category: string; accent_color?: AccentColor | null }) {
  return ACCENTS[walletAccent(wallet)]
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
