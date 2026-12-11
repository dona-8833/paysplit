/**
 * Calendar-day arithmetic on "YYYY-MM-DD" strings. Days are Africa/Lagos days, matching the API;
 * no Date maths happens in the browser's own zone.
 */

export const LAGOS = "Africa/Lagos"

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

export function isIsoDate(value: string | null | undefined): value is string {
  const match = value ? DAY.exec(value) : null
  if (!match) return false
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return date.toISOString().slice(0, 10) === value
}

/** Today's calendar date in a time zone (Lagos by default). */
export function todayIn(timeZone = LAGOS, now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}

function parts(value: string) {
  const [year, month, day] = value.split("-").map(Number)
  return { year, month, day }
}

function iso(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.toISOString().slice(0, 10)
}

export function startOfMonth(value: string) {
  const { year, month } = parts(value)
  return iso(year, month, 1)
}

/** First day of the month `months` before (negative) or after the month of `value`. */
export function shiftMonthStart(value: string, months: number) {
  const { year, month } = parts(value)
  return iso(year, month + months, 1)
}

export function addDays(value: string, days: number) {
  const { year, month, day } = parts(value)
  return iso(year, month, day + days)
}

/** The same day `months` later, clamped to the month's end (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(value: string, months: number) {
  const { year, month, day } = parts(value)
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate()
  return iso(year, month + months, Math.min(day, lastDay))
}

export type PresetKey = "this_month" | "last_month" | "last_3_months" | "year_to_date"

/** The from/to days of a preset, as the API computes them. */
export function presetRange(key: PresetKey, today: string): { from: string; to: string } {
  switch (key) {
    case "this_month":
      return { from: startOfMonth(today), to: today }
    case "last_month":
      return { from: shiftMonthStart(today, -1), to: addDays(startOfMonth(today), -1) }
    case "last_3_months":
      return { from: shiftMonthStart(today, -2), to: today }
    case "year_to_date":
      return { from: `${today.slice(0, 4)}-01-01`, to: today }
  }
}
