/** Labels for the dashboard. */

/** "2026-12-01" -> "Dec 01". */
function dayLabel(value: string) {
  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", timeZone: "UTC" }).format(date)
}

/** "Dec 01 - Dec 09" for a loaded period. */
export function periodRange(from: string, to: string) {
  return `${dayLabel(from)} - ${dayLabel(to)}`
}
