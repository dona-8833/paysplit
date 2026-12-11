import { formatDate, formatDateTime, formatMinorNaira } from "@/lib/format"

/** Admin times are always Lagos time (WAT), with the zone on timestamps. */
export const ADMIN_TIME_ZONE = "Africa/Lagos"

/** "21 Nov 2026, 12:00 pm WAT". */
export const watDateTime = (value: string | null | undefined) =>
  value ? formatDateTime(value, { timeZone: ADMIN_TIME_ZONE, withZone: true }) : "—"

/** "21 Nov 2026" for a timestamp (Lagos day) or a YYYY-MM-DD date. */
export const watDate = (value: string | null | undefined) =>
  value ? formatDate(value, { timeZone: ADMIN_TIME_ZONE, short: false }) : "—"

/** Words for snake_case codes the API sends without a label. */
export function humanize(value: string | null | undefined) {
  if (!value) return "—"
  const words = value.replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export const naira = formatMinorNaira

/** Today in Lagos as YYYY-MM-DD. */
export function lagosToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ADMIN_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}

/** Whole days from one YYYY-MM-DD to another (positive when `to` is later). */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** "4:05" for a number of seconds. */
export function clock(seconds: number) {
  const safe = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`
}

/** An authenticator setup key in groups of 4: "JBSW Y3DP EHPK 3PXP". */
export const groupSecret = (secret: string) => secret.replace(/\s+/g, "").match(/.{1,4}/g)?.join(" ") ?? secret
