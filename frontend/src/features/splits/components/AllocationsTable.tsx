import type { ReactNode } from "react"
import { Link } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { allocationValueText, destinationText } from "@/features/split-rules/format"
import type { RuleDestination, RuleMethod } from "@/features/split-rules/types"
import { MutedTag } from "@/features/transactions/components/TransactionBits"
import { statusPresentation } from "@/features/transactions/labels"

import { allocationPresentation, receiptPath, skippedText, transactionPath } from "../format"
import type { AllocationStatus } from "../types"

/** What the table needs from an allocation: the customer split detail and admin pay-in runs both fit. */
export type AllocationRowData = {
  id: string
  position: number
  priority: number
  rule_name: string
  rule_deleted: boolean
  destination: RuleDestination
  method: RuleMethod
  value: number
  requested_minor: number
  actual_minor: number
  available_before_minor?: number
  status: AllocationStatus
  reason_code: string | null
  reason_message: string | null
  transaction: { id: string; reference: string; status: string; receipt_available?: boolean } | null
}

type AllocationsTableProps = {
  labelledBy: string
  allocations: AllocationRowData[]
  /** The transaction cell. Defaults to links to the customer's transaction and receipt pages. */
  renderTransaction?: (transaction: NonNullable<AllocationRowData["transaction"]>) => ReactNode
  empty?: string
}

/** "What each rule did" (FR-20): one row per rule, in execution order. Data comes in through props. */
export function AllocationsTable({ labelledBy, allocations, renderTransaction, empty = "No rules ran in this split." }: AllocationsTableProps) {
  if (allocations.length === 0) return <p className="px-4 pb-4 text-sm text-ink-600">{empty}</p>
  return (
    <div className="relative overflow-x-auto">
      <table aria-labelledby={labelledBy} className="w-full min-w-[1040px] text-left text-sm leading-5 text-[#171918]">
        <thead className="text-xs leading-[15px] text-[#555653]">
          <tr>
            <th scope="col" className="px-4 py-3 font-normal">#</th>
            <th scope="col" className="px-4 py-3 font-normal">Rule</th>
            <th scope="col" className="px-4 py-3 font-normal">Destination</th>
            <th scope="col" className="px-4 py-3 text-right font-normal">Requested</th>
            <th scope="col" className="px-4 py-3 text-right font-normal">Moved</th>
            <th scope="col" className="px-4 py-3 font-normal">Status</th>
            <th scope="col" className="px-4 py-3 font-normal">Details</th>
          </tr>
        </thead>
        <tbody>
          {allocations.map((allocation) => (
            <AllocationRow key={allocation.id} allocation={allocation} renderTransaction={renderTransaction ?? customerTransactionLinks} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function customerTransactionLinks(transaction: NonNullable<AllocationRowData["transaction"]>) {
  return (
    <span className="flex flex-wrap gap-3">
      <Link to={transactionPath(transaction.id)} className="text-blue-500 hover:underline">
        Transaction {transaction.reference}
      </Link>
      {transaction.receipt_available && (
        <Link to={receiptPath(transaction.id)} className="text-blue-500 hover:underline">
          Receipt
        </Link>
      )}
    </span>
  )
}

function AllocationRow({
  allocation,
  renderTransaction,
}: {
  allocation: AllocationRowData
  renderTransaction: NonNullable<AllocationsTableProps["renderTransaction"]>
}) {
  const transaction = allocation.transaction
  const badge = allocationPresentation(allocation)
  const latest = transaction ? statusPresentation(transaction.status, false, "allocation") : badge
  return (
    <tr className="border-t border-[#e4e4e4] align-top">
      <td className="px-4 py-3 tabular-nums">{allocation.priority}</td>
      <td className="px-4 py-3">
        <span className="flex flex-wrap items-center gap-2">
          {allocation.rule_name}
          {allocation.rule_deleted && <MutedTag>Rule deleted</MutedTag>}
        </span>
        <span className="block text-xs leading-4 text-ink-600">{allocationValueText(allocation.method, allocation.value)}</span>
      </td>
      <td className="px-4 py-3">
        <span className="flex flex-wrap items-center gap-2">
          {destinationText(allocation.destination)}
          {allocation.destination.archived && <MutedTag>Archived</MutedTag>}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <MoneyText minor={allocation.requested_minor} />
      </td>
      <td className="px-4 py-3 text-right">
        <MoneyText minor={allocation.actual_minor} />
      </td>
      <td className="px-4 py-3">
        <StatusBadge tone={badge.tone} label={badge.label} />
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-col gap-1">
          {allocation.status === "skipped" && (
            <span className="text-ink-700">{skippedText(allocation)}</span>
          )}
          {(allocation.status === "pending" || allocation.status === "failed") && (
            <span className={latest.tone === "danger" ? "text-[#a03d3d]" : "text-ink-700"}>
              Latest status: {latest.label}
              {allocation.reason_message ? `. ${allocation.reason_message}` : ""}
            </span>
          )}
          {transaction && renderTransaction(transaction)}
        </div>
      </td>
    </tr>
  )
}
