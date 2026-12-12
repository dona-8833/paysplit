import { categoryLabel, DIRECTION_LABELS, statusPresentation, typeLabel } from "./labels"
import { destinationText } from "./rows"
import type { TransactionListItem } from "./types"

const HEADERS = [
  "Date",
  "Reference",
  "Destination",
  "Type",
  "Category",
  "Direction",
  "Status",
  "Amount (NGN)",
  "Fee (NGN)",
  "Test mode",
]

/** Kobo as a CSV number: 123456 -> "1234.56" (as in the server's statement CSV). */
export function plainAmount(minor: number) {
  const sign = minor < 0 ? "-" : ""
  const abs = Math.abs(minor)
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`
}

/** Neutralises spreadsheet formulas in free text (CSV injection), then quotes the cell if needed. */
function cell(value: string, { text = true } = {}) {
  const safe = text && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** "2026-12-01 10:00" in the given time zone. */
function localStamp(value: string, timeZone: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

/** The selected transactions as CSV, newest first, with a BOM so spreadsheets read UTF-8 names. */
export function selectedTransactionsCsv(items: readonly TransactionListItem[], timeZone = "Africa/Lagos") {
  const rows = [...items]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((item) => [
      cell(localStamp(item.created_at, timeZone), { text: false }),
      cell(item.reference),
      cell(destinationText(item)),
      cell(typeLabel(item.type, item.type_label)),
      cell(item.category ? categoryLabel(item.category) : ""),
      cell(DIRECTION_LABELS[item.direction]),
      cell(statusPresentation(item.display_status, item.is_uncertain).label),
      plainAmount(item.amount_minor),
      plainAmount(item.fee_minor),
      item.is_test ? "Yes" : "No",
    ])
  const header = [...HEADERS]
  header[0] = `Date (${timeZone === "Africa/Lagos" ? "WAT" : timeZone})`
  return "﻿" + [header.map((name) => cell(name)), ...rows].map((row) => row.join(",")).join("\r\n") + "\r\n"
}
