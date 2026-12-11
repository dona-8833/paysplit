import type { BadgeTone } from "@/components/common/StatusBadge"
import { formatMinorNaira } from "@/lib/format"

import type { AllocationStatus, ExecutionAllocation, ExecutionStatus, PreviewAllocation } from "./types"

/** Pending and failed never share a tone with success. */
export const EXECUTION_BADGES: Record<ExecutionStatus, { tone: BadgeTone; label: string }> = {
  successful: { tone: "success", label: "Successful" },
  partially_completed: { tone: "attention", label: "Partially completed" },
  pending: { tone: "pending", label: "Pending" },
  processing: { tone: "pending", label: "Processing" },
  failed: { tone: "danger", label: "Failed" },
}

export const ALLOCATION_BADGES: Record<AllocationStatus, { tone: BadgeTone; label: string }> = {
  successful: { tone: "success", label: "Successful" },
  pending: { tone: "pending", label: "Pending" },
  failed: { tone: "danger", label: "Failed" },
  skipped: { tone: "neutral", label: "Skipped" },
}

export function executionBadge(status: string) {
  return EXECUTION_BADGES[status as ExecutionStatus] ?? { tone: "neutral" as const, label: status }
}

export function allocationBadge(status: string) {
  return ALLOCATION_BADGES[status as AllocationStatus] ?? { tone: "neutral" as const, label: status }
}

export const TRIGGER_LABELS = { automatic: "Automatic", manual: "Manual" } as const

/** Preview line: "To Wallet", "Transfer" or "Skipped: <reason>". */
export function expectedOutcomeText(allocation: Pick<PreviewAllocation, "expected_outcome" | "reason_message">) {
  if (allocation.expected_outcome === "allocate") return "To Wallet"
  if (allocation.expected_outcome === "transfer") return "Transfer"
  return `Skipped: ${allocation.reason_message ?? "this rule won't run"}`
}

/** Why an allocation was skipped, with the amounts when funds ran out. */
export function skippedText(allocation: Pick<ExecutionAllocation, "reason_code" | "reason_message" | "requested_minor" | "available_before_minor">) {
  if (allocation.reason_code === "INSUFFICIENT_FUNDS") {
    return `Skipped: insufficient funds. Needed ${formatMinorNaira(allocation.requested_minor)}, ${formatMinorNaira(allocation.available_before_minor)} was available.`
  }
  return `Skipped: ${allocation.reason_message ?? "this rule didn't run"}`
}

/** Readable form of a transaction status: "in_review" -> "In review". */
export function statusWords(status: string) {
  const words = status.replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Run Now reasons the server may send without a message. */
const RUN_NOW_REASONS: Record<string, string> = {
  NO_UNALLOCATED_FUNDS: "No new salary to split",
  NO_ACTIVE_RULES: "Activate a split rule first",
  SPLIT_IN_PROGRESS: "A split is already running",
}

export function runNowReason(reasonCode: string | null, message: string | null) {
  return message ?? (reasonCode && RUN_NOW_REASONS[reasonCode]) ?? "Run Now isn't available right now."
}

/** Where an execution's transaction and receipt live (FR-22/23). */
export const transactionPath = (id: string) => `/transactions/${encodeURIComponent(id)}`
export const receiptPath = (id: string) => `/transactions/${encodeURIComponent(id)}/receipt`
export const executionPath = (id: string) => `/splits/executions/${encodeURIComponent(id)}`
