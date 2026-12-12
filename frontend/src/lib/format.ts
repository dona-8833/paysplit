const nairaFormatter = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 })

/** 850000 -> "₦850,000" */
export function formatNaira(amount: number) {
  return `₦${nairaFormatter.format(amount)}`
}

/** Keeps the digits of a typed amount: "₦1,500,000" -> "1500000". */
export function parseAmountInput(value: string) {
  return value.replace(/\D/g, "").replace(/^0+(?=\d)/, "")
}

/** Display form of a digits-only amount while typing: "1500000" -> "₦1,500,000", "" -> "". */
export function formatAmountInput(digits: string) {
  return digits ? formatNaira(Number(digits)) : ""
}

/** 1 -> "1st", 22 -> "22nd", 28 -> "28th" */
export function ordinal(day: number) {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"
  return `${day}${suffix}`
}

/** "Good Morning" / "Good Afternoon" / "Good Evening" for the given time. */
export function greeting(date: Date) {
  const hour = date.getHours()
  if (hour < 12) return "Good Morning"
  if (hour < 17) return "Good Afternoon"
  return "Good Evening"
}

/** Date as shown in the dashboard hero: { weekday: "Saturday", rest: "December 25th, 2025" }. */
export function longDateParts(date: Date) {
  return {
    weekday: date.toLocaleDateString("en-US", { weekday: "long" }),
    rest: `${date.toLocaleDateString("en-US", { month: "long" })} ${ordinal(date.getDate())}, ${date.getFullYear()}`,
  }
}

/** Kobo (integer minor units) -> "₦12,500.50". */
/** Kobo -> "₦850,000", with kobo only when there are some ("₦850,000.50"), as on the dashboard. */
export function formatNairaWhole(minor: number) {
  const digits = minor % 100 === 0 ? 0 : 2
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 100)
}

export function formatMinorNaira(minor: number) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 2 }).format(minor / 100)
}

const COUNTRY_TIME_ZONES: Record<string, string> = { NG: "Africa/Lagos" }

/** The time zone we show times in for a profile country; undefined means the browser's own. */
export function timeZoneForCountry(countryCode: string | null | undefined) {
  return countryCode ? COUNTRY_TIME_ZONES[countryCode.toUpperCase()] : undefined
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/**
 * A server date or timestamp in the user's locale. A date-only value ("2026-12-28") is a calendar
 * day, not an instant, so it's shown as that day whatever the zone; timestamps use `timeZone`.
 */
export function formatDate(
  value: string,
  {
    timeZone,
    locale,
    withWeekday = false,
    short = false,
  }: { timeZone?: string; locale?: string; withWeekday?: boolean; short?: boolean } = {},
) {
  const dateOnly = DATE_ONLY.test(value)
  const date = new Date(dateOnly ? `${value}T12:00:00Z` : value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: short ? "short" : "long",
    ...(short ? {} : { year: "numeric" as const }),
    ...(withWeekday ? { weekday: "short" as const } : {}),
    timeZone: dateOnly ? "UTC" : timeZone,
  }).format(date)
}

/** "December" for the month before a date-only value ("2027-01-28" -> "December"). */
export function previousMonthName(value: string, locale?: string) {
  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return ""
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - 1)
  return new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(date)
}

/** Short name of a zone at a moment, e.g. "WAT" for Africa/Lagos. */
export function zoneName(timeZone: string, at = new Date()) {
  const part = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "short" })
    .formatToParts(at)
    .find((item) => item.type === "timeZoneName")?.value
  // Lagos is reported as "GMT+1" by some engines; WAT is what people read.
  return timeZone === "Africa/Lagos" ? "WAT" : (part ?? timeZone)
}

/** A timestamp as date and time in a zone: "21 Nov 2026, 12:00 pm", plus " WAT" with `withZone`. */
export function formatDateTime(value: string, { timeZone = "Africa/Lagos", withZone = false }: { timeZone?: string; withZone?: boolean } = {}) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const text = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(date)
  return withZone ? `${text} ${zoneName(timeZone, date)}` : text
}

/** Two calendar days as a range: "1–31 Dec 2026", "1 Nov – 11 Dec 2026", "1 Dec 2025 – 11 Jan 2026". */
export function formatDayRange(from: string, to: string) {
  const day = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`))
  if (from === to) return day(to, { day: "numeric", month: "short", year: "numeric" })
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  const sameMonth = sameYear && from.slice(5, 7) === to.slice(5, 7)
  const end = day(to, { day: "numeric", month: "short", year: "numeric" })
  if (sameMonth) return `${day(from, { day: "numeric" })}–${end}`
  return `${day(from, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" })} – ${end}`
}

/** Kobo as a short axis label: 1_250_000_00 -> "₦1.25m", 45_000_00 -> "₦45k". Integer maths only. */
export function formatCompactMinor(minor: number) {
  const sign = minor < 0 ? "-" : ""
  const naira = Math.trunc(Math.abs(minor) / 100)
  const compact = new Intl.NumberFormat("en-NG", { notation: "compact", maximumFractionDigits: 2 }).format(naira)
  return `${sign}₦${compact.toLowerCase()}`
}

/** A pay cycle ("2026-12", or any date in that month) as "Dec 2026". Unknown shapes are shown as sent. */
export function formatPayCycle(value: string | null | undefined) {
  if (!value) return ""
  const match = /^(\d{4})-(\d{2})/.exec(value)
  if (!match) return value
  const [year, month] = [Number(match[1]), Number(match[2])]
  if (month < 1 || month > 12) return value
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 15)))
}
