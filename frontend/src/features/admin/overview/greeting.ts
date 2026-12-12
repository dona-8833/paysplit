import { ADMIN_TIME_ZONE } from "../lib/format"

/** "Good Afternoon" by the hour in Lagos. */
export function greeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: ADMIN_TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(now))
  return hour < 12 ? "Good Morning" : hour < 17 ? "Good Afternoon" : "Good Evening"
}

const ordinal = (day: number) => {
  const tens = day % 100
  if (tens >= 11 && tens <= 13) return `${day}th`
  return `${day}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"}`
}

/** ["Saturday", "December 12th, 2026"] in Lagos. */
export function longDate(now = new Date()): [string, string] {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: ADMIN_TIME_ZONE, weekday: "long", month: "long", day: "numeric", year: "numeric" })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  )
  return [parts.weekday ?? "", `${parts.month} ${ordinal(Number(parts.day))}, ${parts.year}`]
}
