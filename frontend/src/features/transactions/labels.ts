import type { BadgeTone } from "@/components/common/StatusBadge"

import type { Direction, DisplayStatus, TransactionType } from "./types"

/** The one place transaction types, statuses and directions get their words and tones. */

export const TYPE_LABELS: Record<TransactionType, string> = {
  salary_credit: "Salary received",
  wallet_allocation: "Wallet allocation",
  beneficiary_transfer: "Beneficiary transfer",
  wallet_to_salary: "Moved to salary account",
  transfer_reversal: "Transfer reversal",
  fee: "Fee",
  refund: "Refund",
}

/** Pending and retrying share the waiting tone; only "successful" is ever green. */
export const STATUS_BADGES: Record<DisplayStatus, { tone: BadgeTone; label: string }> = {
  successful: { tone: "success", label: "Successful" },
  pending: { tone: "pending", label: "Pending" },
  retrying: { tone: "pending", label: "Retrying" },
  failed: { tone: "danger", label: "Failed" },
  reversed: { tone: "neutral", label: "Reversed" },
}

export const DIRECTION_LABELS: Record<Direction, string> = {
  in: "Money in",
  out: "Money out",
  internal: "Moved between your accounts",
}

/** Shown on retrying rows and on any transfer whose outcome the bank hasn't confirmed. */
export const UNCERTAIN_HINT = "Waiting for the bank. We won't pay twice."

export const RECEIPT_UNAVAILABLE = "Receipts are available once a transaction is successful."

export function typeLabel(type: string, fallback?: string) {
  return TYPE_LABELS[type as TransactionType] ?? fallback ?? type
}

/**
 * Badge for a transaction. An uncertain transfer is shown as waiting even if its raw status says
 * failed: we don't know yet, and failure wording would invite a second payment.
 */
export function statusBadge(item: { display_status: DisplayStatus | string; is_uncertain?: boolean }) {
  if (item.is_uncertain) return STATUS_BADGES.retrying
  return STATUS_BADGES[item.display_status as DisplayStatus] ?? { tone: "neutral" as const, label: item.display_status }
}

/** Whether the row should carry the "waiting for the bank" hint. */
export function isWaitingOnBank(item: { display_status: string; is_uncertain?: boolean }) {
  return Boolean(item.is_uncertain) || item.display_status === "retrying"
}

/** Wallet and beneficiary categories, e.g. "savings" -> "Savings". */
export function categoryLabel(category: string) {
  const words = category.replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}
