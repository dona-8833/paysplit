/**
 * Percentages as basis points (1250 = 12.5%), converted with string maths so a typed "12.5" never
 * goes through floating point.
 */

export type ParsedPercent = { ok: true; bp: number } | { ok: false; error: string }

const MAX_BP = 10_000

/** "12.5" -> 1250. Accepts 0.01 to 100 with at most 2 decimals; a trailing "%" is ignored. */
export function parsePercentToBp(input: string): ParsedPercent {
  const text = input.trim().replace(/%$/, "").trim()
  if (!text) return { ok: false, error: "Enter a percentage" }
  if (text.startsWith("-")) return { ok: false, error: "Enter a percentage above zero" }
  if (!/^\d*(\.\d*)?$/.test(text)) return { ok: false, error: "Use numbers only, like 12.5" }
  const [whole, fraction = ""] = text.split(".")
  if (fraction.length > 2) return { ok: false, error: "Use at most 2 decimal places" }
  if (!whole && !fraction) return { ok: false, error: "Enter a percentage" }
  const digits = `${whole || "0"}${fraction.padEnd(2, "0")}`.replace(/^0+(?=\d)/, "")
  if (digits.length > 5) return { ok: false, error: "Use 100% or less" }
  const bp = Number(digits)
  if (bp <= 0) return { ok: false, error: "Use at least 0.01%" }
  if (bp > MAX_BP) return { ok: false, error: "Use 100% or less" }
  return { ok: true, bp }
}

/** 1250 -> "12.5", 1000 -> "10", 1 -> "0.01". For inputs and labels. */
export function bpToPercentText(bp: number) {
  const digits = String(Math.trunc(Math.abs(bp))).padStart(3, "0")
  const whole = digits.slice(0, -2)
  const fraction = digits.slice(-2).replace(/0+$/, "")
  return fraction ? `${whole}.${fraction}` : whole
}

/** 1250 -> "12.5%". */
export function formatBp(bp: number) {
  return `${bpToPercentText(bp)}%`
}

/** That share of an amount in kobo, rounded down; BigInt keeps large salaries exact. */
export function shareOfMinor(minor: number, bp: number) {
  return Number((BigInt(Math.trunc(minor)) * BigInt(Math.trunc(bp))) / BigInt(MAX_BP))
}
