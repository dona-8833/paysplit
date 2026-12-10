/**
 * Naira text <-> integer kobo, without floating-point maths: the text is split at the decimal point
 * and each part is handled as digits.
 */

export type ParsedAmount = { ok: true; minor: number } | { ok: false; error: string }

const ALLOWED = /^[\d,]*(\.\d*)?$/

/** "1,500.5" -> 150050. Accepts commas and up to 2 decimals; rejects 0, negatives and anything else. */
export function parseNairaToKobo(input: string): ParsedAmount {
  const text = input.trim().replace(/^₦/, "").trim()
  if (!text) return { ok: false, error: "Enter an amount" }
  if (text.startsWith("-")) return { ok: false, error: "Enter an amount above zero" }
  if (!ALLOWED.test(text)) return { ok: false, error: "Use numbers only, like 25,000.50" }
  const [wholeText, fraction = ""] = text.split(".")
  const whole = wholeText.replace(/,/g, "")
  if (fraction.length > 2) return { ok: false, error: "Use at most 2 decimal places" }
  if (!whole && !fraction) return { ok: false, error: "Enter an amount" }
  const digits = `${whole || "0"}${fraction.padEnd(2, "0")}`.replace(/^0+(?=\d)/, "")
  if (digits.length > 15) return { ok: false, error: "That amount is too large" }
  const minor = Number(digits)
  if (minor <= 0) return { ok: false, error: "Enter an amount above zero" }
  return { ok: true, minor }
}

/** 150050 -> "1,500.50"; whole naira drop the decimals: 150000 -> "1,500". For prefilling inputs. */
export function koboToInput(minor: number) {
  const digits = String(Math.trunc(Math.abs(minor))).padStart(3, "0")
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  const fraction = digits.slice(-2)
  return fraction === "00" ? whole : `${whole}.${fraction}`
}
