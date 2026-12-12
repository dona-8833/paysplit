import type { ReactNode } from "react"
import { cn } from "cn"

import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { statusPresentation } from "@/features/transactions/labels"
import { formatDate } from "@/lib/format"

export type HistoryRow = {
  id: string
  reference: string
  description: string
  status: string
  /** The bank hasn't confirmed the outcome: shown as waiting, never as failed. */
  isUncertain?: boolean
  createdAt: string
  amount: ReactNode
  action?: ReactNode
}

type HistoryTableProps = {
  title: string
  rows: HistoryRow[]
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  emptyMessage: string
  page: number
  hasPrevious: boolean
  hasNext: boolean
  onPrevious: () => void
  onNext: () => void
  footer?: ReactNode
  className?: string
}

/** A server-paginated list of transactions (wallet activity, beneficiary transfers). */
export function HistoryTable(props: HistoryTableProps) {
  const { title, rows, isLoading, isError, onRetry, emptyMessage, page, hasPrevious, hasNext, onPrevious, onNext, footer } = props
  const titleId = `${title.replace(/\W+/g, "-").toLowerCase()}-title`
  return (
    <section aria-labelledby={titleId} className={cn("flex flex-col rounded-[20px] border border-[#e4e4e4] bg-[#fff]", props.className)}>
      <h3 id={titleId} className="px-4 pt-4 pb-3 text-lg leading-[22px] text-[#171918]">
        {title}
      </h3>
      {isLoading ? (
        <p role="status" className="px-4 pb-4 text-sm text-ink-600">
          Loading…
        </p>
      ) : isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 px-4 pb-4 text-sm text-ink-700">
          We couldn&apos;t load this history.
          <Button type="button" variant="light-outline" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-ink-600">{emptyMessage}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm leading-5 text-[#171918]">
            <thead className="text-xs leading-[15px] text-[#555653]">
              <tr>
                <th scope="col" className="px-4 py-3 font-normal">Reference</th>
                <th scope="col" className="px-4 py-3 font-normal">Description</th>
                <th scope="col" className="px-4 py-3 font-normal">Date</th>
                <th scope="col" className="px-4 py-3 font-normal">Status</th>
                <th scope="col" className="px-4 py-3 text-right font-normal">Amount</th>
                <th scope="col" className="px-4 py-3 font-normal">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-[#e4e4e4]">
                  <td className="px-4 py-3 font-mono text-xs">{row.reference}</td>
                  <td className="px-4 py-3">{row.description}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(row.createdAt)}</td>
                  <td className="px-4 py-3">
                    <RowStatus status={row.status} isUncertain={row.isUncertain} />
                  </td>
                  <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{row.amount}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e4e4e4] px-4 py-3 text-sm">
        <div>{footer}</div>
        {(hasPrevious || hasNext) && (
          <nav aria-label={`${title} pages`} className="flex items-center gap-2">
            <Button type="button" variant="light-outline" disabled={!hasPrevious} onClick={onPrevious}>
              Previous
            </Button>
            <span aria-live="polite">Page {page}</span>
            <Button type="button" variant="light-outline" disabled={!hasNext} onClick={onNext}>
              Next
            </Button>
          </nav>
        )}
      </div>
    </section>
  )
}

function RowStatus({ status, isUncertain }: { status: string; isUncertain?: boolean }) {
  const presentation = statusPresentation(status.toLowerCase(), isUncertain)
  return <StatusBadge tone={presentation.tone} label={presentation.label} />
}
