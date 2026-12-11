import { Link } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { executionPath, executionPresentation, transactionPath } from "@/features/splits/format"
import { triggerLabel } from "@/features/transactions/labels"
import type { ExecutionSummary } from "@/features/splits/types"
import { TestTag, TransactionAmount, TransactionStatus } from "@/features/transactions/components/TransactionBits"
import type { TransactionListItem } from "@/features/transactions/types"
import { formatDate, formatDateTime } from "@/lib/format"

type RecentActivityProps = {
  splits: ExecutionSummary[]
  transactions: TransactionListItem[]
  timeZone?: string
}

/** The latest splits and transactions, each linking to its detail, with "View all". */
export function RecentActivity({ splits, transactions, timeZone = "Africa/Lagos" }: RecentActivityProps) {
  return (
    <section aria-labelledby="activity-title" className="flex min-w-0 flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] px-[7px] font-inter">
      <div className="flex min-h-[58px] items-center justify-between gap-3 py-2 pr-[18px] pl-4">
        <h2 id="activity-title" className="text-lg leading-[22px] text-[#171918]">
          Recent activity &amp; splits
        </h2>
        <Link to="/transactions" className="flex items-center gap-1 text-sm leading-5 text-blue-500 hover:underline">
          View all
          <img src="/images/dashboard/chevron-right-blue-16.svg" alt="" width={16} height={16} className="block size-4" />
        </Link>
      </div>

      <div className="mb-[7px] flex flex-col overflow-hidden rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        {splits.length > 0 && (
          <>
            <h3 className="px-4 pt-3 text-xs font-medium tracking-wide text-[#555653] uppercase">Splits</h3>
            <ul className="divide-y divide-[#efefef]">
              {splits.map((split) => (
                <li key={split.id}>
                  <Link to={executionPath(split.id)} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-[#fafafa]">
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[#171918]">
                        {triggerLabel(split.trigger)} split · {split.reference}
                      </span>
                      <span className="text-xs text-[#555653]">{formatDate(split.executed_at, { timeZone })}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      <MoneyText minor={split.available_minor} />
                      <StatusBadge tone={executionPresentation(split.status).tone} label={executionPresentation(split.status).label} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {transactions.length > 0 && (
          <>
            <h3 className="px-4 pt-3 text-xs font-medium tracking-wide text-[#555653] uppercase">Transactions</h3>
            <ul className="divide-y divide-[#efefef]">
              {transactions.map((item) => (
                <li key={item.id}>
                  <Link to={transactionPath(item.id)} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-[#fafafa]">
                    <span className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[#171918]">{item.description}</span>
                        {item.is_test && <TestTag />}
                      </span>
                      <span className="text-xs text-[#555653]">{formatDateTime(item.created_at, { timeZone })}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      <TransactionAmount minor={item.amount_minor} direction={item.direction} status={item.display_status} isUncertain={item.is_uncertain} />
                      <TransactionStatus item={item} inLink />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {splits.length === 0 && transactions.length === 0 && (
          <div className="flex h-[139px] flex-col items-center justify-center gap-1 px-4 text-center">
            <span className="text-lg leading-[22px] text-[#000]">No activity yet</span>
            <span className="text-sm leading-5 text-[#000]">Salary payments, splits and transfers will appear here.</span>
          </div>
        )}
      </div>
    </section>
  )
}
