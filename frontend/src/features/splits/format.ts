import { statusPresentation } from "@/features/transactions/labels"
import { formatMinorNaira } from "@/lib/format"

import type { ExecutionAllocation, PreviewAllocation } from "./types"

/**
 * An allocation's status in the shared vocabulary. Its transfer's own status wins when it has one:
 * a transfer the bank is still retrying reads "Waiting for the bank", never "Failed".
 */
export function allocationPresentation(allocation: { status: string; transaction: { status: string } | null }) {
  const transferStatus = allocation.transaction?.status
  const waiting = transferStatus === "retrying" || transferStatus === "processing" || transferStatus === "pending"
  return statusPresentation(waiting ? transferStatus : allocation.status, false, "allocation")
}

export const executionPresentation = (status: string) => statusPresentation(status, false, "execution")


/** Preview line: "To Wallet", "Transfer" or "Skipped: <reason>". */
export function expectedOutcomeText(allocation: Pick<PreviewAllocation, "expected_outcome" | "reason_message">) {
  if (allocation.expected_outcome === "allocate") return "To Wallet"
  if (allocation.expected_outcome === "transfer") return "Transfer"
  return `Skipped: ${allocation.reason_message ?? "this rule won't run"}`
}

/** Why an allocation was skipped, with the amounts when funds ran out. */
export function skippedText(
  allocation: Pick<ExecutionAllocation, "reason_code" | "reason_message" | "requested_minor"> & { available_before_minor?: number },
) {
  if (allocation.reason_code === "INSUFFICIENT_FUNDS" && allocation.available_before_minor !== undefined) {
    return `Skipped: insufficient funds. Needed ${formatMinorNaira(allocation.requested_minor)}, ${formatMinorNaira(allocation.available_before_minor)} was available.`
  }
  return `Skipped: ${allocation.reason_message ?? "this rule didn't run"}`
}

/** Run Now reasons the server may send without a message. */
const RUN_NOW_REASONS: Record<string, string> = {
  NO_UNALLOCATED_FUNDS: "No money in your salary account to split",
  NO_ACTIVE_RULES: "Activate a split rule first",
  INSUFFICIENT_FUNDS: "Your salary balance doesn't cover your rules",
  NOTHING_TO_SPLIT: "None of your active rules can move money right now",
  SPLIT_IN_PROGRESS: "A split is already running",
}

export function runNowReason(reasonCode: string | null, message: string | null) {
  return message ?? (reasonCode && RUN_NOW_REASONS[reasonCode]) ?? "Run Now isn't available right now."
}

/** Where an execution's transaction and receipt live (FR-22/23). */
export const transactionPath = (id: string) => `/transactions/${encodeURIComponent(id)}`
export const receiptPath = (id: string) => `/transactions/${encodeURIComponent(id)}/receipt`
export const executionPath = (id: string) => `/splits/executions/${encodeURIComponent(id)}`
