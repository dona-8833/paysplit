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
