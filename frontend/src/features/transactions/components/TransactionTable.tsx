import { cn } from "cn"

import { CategoryTag } from "@/components/common/CategoryTag"
import { StatusBadge } from "@/components/common/StatusBadge"
import { TableEmpty } from "@/components/common/TablePanel"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import type { useRowSelection } from "@/hooks/useRowSelection"
import type { Transaction } from "../data"
import { formatSignedAmount, formatTableDate, KIND_STYLES } from "../format"
import { exportReceipt } from "../receipt"

/** Column widths of the full-width ledger tables (Transactions, All Wallet Activity). */
export const WIDE_COLUMNS = "grid-cols-[42px_281px_281px_203px_211px_123px_minmax(120px,1fr)_20px]"

type TransactionTableProps = {
  labelledBy: string
  rows: Transaction[]
  /** Entries matching the current search and filter, across all pages. */
  total: number
  selection: ReturnType<typeof useRowSelection>
  onOpen: (transaction: Transaction) => void
  /** Last column: a chevron opening the details, or a receipt download. */
  action?: "details" | "download"
  /** Tailwind grid-cols class; defaults to the full-width layout. */
  columns?: string
  /** Width in px below which the table scrolls sideways. */
  minWidth?: number
}

/** Ledger rows: reference, destination, category, date, status and signed amount. */
export function TransactionTable({
  labelledBy,
  rows,
  total,
  selection,
  onOpen,
  action = "details",
  columns = WIDE_COLUMNS,
  minWidth = 1340,
}: TransactionTableProps) {
  const ids = rows.map((row) => row.id)
  const gridClass = cn("grid items-center pr-[10px] pl-[14px]", columns)

  return (
    <>
      <div role="table" aria-labelledby={labelledBy} aria-rowcount={total + 1} className="overflow-x-auto">
        <div style={{ minWidth }}>
          <div role="row" className={cn(gridClass, "h-[45px] text-xs leading-[15px] text-[#555653]")}>
            <span role="columnheader">
              <TableCheckbox
                aria-label="Select all entries on this page"
                checked={selection.allChecked(ids)}
                disabled={rows.length === 0}
                onChange={() => selection.toggleAll(ids)}
              />
            </span>
            <span role="columnheader">Reference</span>
            <span role="columnheader">Destination</span>
            <span role="columnheader">Category</span>
            <span role="columnheader">Date</span>
            <span role="columnheader">Status</span>
            <span role="columnheader">Amount</span>
            <span role="columnheader" className="sr-only">
              {action === "details" ? "Details" : "Receipt"}
            </span>
          </div>

          {rows.map((tx) => (
            <div
              role="row"
              key={tx.id}
              onClick={() => onOpen(tx)}
              className={cn(
                gridClass,
                "h-[50px] cursor-pointer border-t border-[#e4e4e4] text-sm leading-5 text-[#171918] transition-colors hover:bg-[#fafbfc]",
              )}
            >
              <span role="cell" onClick={(event) => event.stopPropagation()}>
                <TableCheckbox
                  aria-label={`Select ${tx.reference}`}
                  checked={selection.checked.has(tx.id)}
                  onChange={() => selection.toggle(tx.id)}
                />
              </span>
              <span role="cell" className="truncate tracking-[0.3px]">
                {tx.reference}
              </span>
              <span role="cell" className="flex min-w-0 items-center gap-[14px]">
                <img src={KIND_STYLES[tx.kind].icon} alt="" width={20} height={20} className="block size-5 shrink-0" />
                <span className="truncate tracking-[0.2px]">{tx.destination}</span>
              </span>
              <span role="cell" className="min-w-0">
                <CategoryTag>{tx.category}</CategoryTag>
              </span>
              <span role="cell" className="truncate tracking-[0.2px]">
                {formatTableDate(tx.timestamp)}
              </span>
              <span role="cell">
                <StatusBadge status={tx.status} />
              </span>
              <span role="cell" className={cn("truncate", KIND_STYLES[tx.kind].amountClass)}>
                {formatSignedAmount(tx)}
              </span>
              <span role="cell">
                {action === "details" ? (
                  <button
                    type="button"
                    aria-label={`View details of ${tx.reference}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      onOpen(tx)
                    }}
                    className="block rounded-[6px] hover:bg-[#f2f2f2]"
                  >
                    <img src="/images/dashboard/chevron-right.svg" alt="" width={20} height={20} className="block size-5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Download receipt for ${tx.reference}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      exportReceipt(tx)
                    }}
                    className="flex size-5 items-center justify-center rounded-[6px] hover:bg-[#f2f2f2]"
                  >
                    <img src="/images/destinations/download.svg" alt="" width={16} height={16} className="block size-4" />
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>
      {rows.length === 0 && <TableEmpty title="No matching entries" message="Try another search or filter." />}
    </>
  )
}
