import { formatNaira } from "@/lib/format"
import type { Transaction, TransactionKind } from "./data"

const TIME_ZONE = "Africa/Lagos"

const dateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TIME_ZONE })
const timeFormatter = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: TIME_ZONE })

/** "2025-11-21T11:00:00Z" -> { date: "Nov 21, 2025", time: "12:00 PM" } in Lagos time. */
function dateParts(iso: string) {
  const value = new Date(iso)
  return { date: dateFormatter.format(value), time: timeFormatter.format(value) }
}

/** Table form: "Nov 21, 2025 | 12:00PM". */
export function formatTableDate(iso: string) {
  const { date, time } = dateParts(iso)
  return `${date} | ${time.replace(" ", "")}`
}

/** Details form: "Nov 21, 2025 at 12:00 PM". */
export function formatDetailDate(iso: string) {
  const { date, time } = dateParts(iso)
  return `${date} at ${time}`
}

/** Money leaving the salary account is shown with a minus sign; income without one. */
export function formatSignedAmount({ kind, amount }: Pick<Transaction, "kind" | "amount">) {
  return kind === "salary" ? formatNaira(amount) : `-${formatNaira(amount)}`
}

export const KIND_STYLES: Record<TransactionKind, { icon: string; amountClass: string; label: string }> = {
  wallet: { icon: "/images/dashboard/money-send.svg", amountClass: "text-blue-500", label: "Wallet" },
  beneficiary: { icon: "/images/transactions/money-send-red.svg", amountClass: "text-[#c65948]", label: "Beneficiary" },
  salary: { icon: "/images/transactions/money-receive-green.svg", amountClass: "text-[#0f9523]", label: "Salary" },
}
