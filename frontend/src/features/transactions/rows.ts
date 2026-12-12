import type { TransactionListItem } from "./types"

/** "Dec Trip Fund Wallet", "Transfer to Funke Adebayo", "Transfer from Talent Nation". */
export function destinationText(item: TransactionListItem) {
  if (item.direction === "in") return item.source_label ? `Transfer from ${item.source_label}` : item.description
  if (item.type === "wallet_allocation" && item.destination_label) {
    return /wallet$/i.test(item.destination_label) ? item.destination_label : `${item.destination_label} Wallet`
  }
  if (item.type === "beneficiary_transfer" && item.destination_label) return `Transfer to ${item.destination_label}`
  return item.destination_label ?? item.description
}

/** "Nov 21, 2025 | 12:00PM" in the user's time zone. */
export function rowDateTime(value: string, timeZone: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone }).format(date)
  const time = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone })
    .format(date)
    .replace(/\s/g, "")
  return `${day} | ${time}`
}
