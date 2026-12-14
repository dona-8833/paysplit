import type { BadgeTone } from "@/components/common/StatusBadge"

import type { Direction, TransactionType } from "./types"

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

/** What a status looks like: its words, its colour family, and the "waiting for the bank" hint. */
export type StatusPresentation = { tone: BadgeTone; label: string; waitingOnBank: boolean }

/** What the status belongs to. Only the wording of a few shared statuses differs between them. */
export type StatusSubject = "transaction" | "allocation" | "execution"

const WAITING: StatusPresentation = { tone: "pending", label: "Waiting for the bank", waitingOnBank: true }

/**
 * The one mapping from a transfer, allocation or split status to what the user sees (FR-27/28).
 * Only "successful" is green. Retrying, processing and uncertain transfers wait in amber and are
 * never called failed: the bank may still pay, and "Failed" would invite a second payment.
 * Unknown statuses are shown neutrally in their own words, never as a success.
 */
export function statusPresentation(
  displayStatus: string,
  isUncertain = false,
  subject: StatusSubject = "transaction",
): StatusPresentation {
  if (isUncertain || displayStatus === "retrying") {
    return subject === "transaction" ? { tone: "pending", label: "Retrying", waitingOnBank: true } : WAITING
  }
  switch (displayStatus) {
    case "successful":
      // Transactions say "Success", as in the design's status pills.
      return { tone: "success", label: subject === "transaction" ? "Success" : "Successful", waitingOnBank: false }
    case "pending":
    case "processing":
      if (subject === "allocation") return WAITING
      return { tone: "pending", label: subject === "execution" && displayStatus === "processing" ? "Processing" : "Pending", waitingOnBank: false }
    case "failed":
      return { tone: "danger", label: "Failed", waitingOnBank: false }
    case "reversed":
      return { tone: "neutral", label: "Reversed", waitingOnBank: false }
    case "partially_completed":
      return { tone: "attention", label: "Partially completed", waitingOnBank: false }
    case "skipped":
      return { tone: "neutral", label: "Skipped", waitingOnBank: false }
    default: {
      const words = displayStatus.replace(/_/g, " ")
      return { tone: "neutral", label: words.charAt(0).toUpperCase() + words.slice(1), waitingOnBank: false }
    }
  }
}

export const DIRECTION_LABELS: Record<Direction, string> = {
  in: "Money in",
  out: "Money out",
  internal: "Moved between your accounts",
}

/** Shown on retrying rows and on any transfer whose outcome the bank hasn't confirmed. */
export const UNCERTAIN_HINT = "Waiting for the bank. We won't pay twice."

export const RECEIPT_UNAVAILABLE = "Receipts are available once a transaction is successful."

/** The type label of the salary credit an admin test pay-in creates (FR-32). */
export const TEST_PAYIN_TYPE_LABEL = "Test salary pay-in"

/**
 * A transaction type's words. The server's label wins for an admin test pay-in, so the customer sees
 * "Test salary pay-in" rather than "Salary received" (shown with the Test tag).
 */
export function typeLabel(type: string, serverLabel?: string) {
  if (serverLabel === TEST_PAYIN_TYPE_LABEL) return TEST_PAYIN_TYPE_LABEL
  return TYPE_LABELS[type as TransactionType] ?? serverLabel ?? type
}

/** How a split started. "admin" is a test pay-in started from the PaySplit admin console. */
export const TRIGGER_LABELS: Record<string, string> = {
  automatic: "Automatic",
  manual: "Run Now",
  admin: "Started by PaySplit (test)",
  // The demo account's test salary: split on arrival, like a real automatic split.
  demo: "Automatic",
}

export function triggerLabel(trigger: string) {
  return TRIGGER_LABELS[trigger] ?? trigger
}

/** Whether the row should carry the "waiting for the bank" hint. */
export function isWaitingOnBank(item: { display_status: string; is_uncertain?: boolean }) {
  return statusPresentation(item.display_status, item.is_uncertain).waitingOnBank
}

/** Wallet and beneficiary categories, e.g. "savings" -> "Savings". */
export function categoryLabel(category: string) {
  const words = category.replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}
