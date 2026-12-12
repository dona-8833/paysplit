import { Link } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { FilterTabs, TablePanel } from "@/components/common/TablePanel"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { useTimeZone } from "@/features/onboarding/hooks"
import { useTableParams } from "@/hooks/useTableParams"
import { formatDate } from "@/lib/format"

import { RunNowButton } from "./components/RunNowButton"
import { triggerLabel } from "@/features/transactions/labels"

import { executionPath, executionPresentation } from "./format"
import { useExecutions } from "./hooks"
import { EXECUTION_FILTERS, type ExecutionFilter } from "./types"

/** Split history (FR-20): every split, automatic or manual, newest first. */
export function SplitHistoryPage() {
  const table = useTableParams(EXECUTION_FILTERS.map((entry) => entry.value), "all")
  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title="Split History"
        breadcrumbs={[
          { label: "Dashboard", to: "/dashboard" },
          { label: "Split Rules", to: "/split-rules" },
          { label: "History" },
        ]}
        actions={<RunNowButton />}
      />
      <div className="px-2 md:px-5">
        {/* Keyed by filter so a new filter starts again from the first page. */}
        <HistoryTable key={table.filter} filter={table.filter} onFilter={table.setFilter} />
      </div>
    </div>
  )
}

function HistoryTable({ filter, onFilter }: { filter: ExecutionFilter; onFilter: (value: ExecutionFilter) => void }) {
  const executions = useExecutions(filter)
  const timeZone = useTimeZone()
  const items = executions.data?.items ?? []

  return (
    <TablePanel
      title="All Splits"
      titleId="splits-title"
      tools={<FilterTabs label="Filter by status" options={EXECUTION_FILTERS} value={filter} onChange={onFilter} />}
      footer={
        executions.hasPrevious || executions.hasNext ? (
          <div className="flex min-h-[63px] items-center justify-between gap-3 py-3 pr-[10px] pl-[9px] text-sm">
            <span className="text-[#555653]">Page {executions.page}</span>
            <div className="flex gap-2">
              <Button type="button" variant="light-outline" disabled={!executions.hasPrevious} onClick={executions.previous}>
                Previous
              </Button>
              <Button type="button" variant="light-outline" disabled={!executions.hasNext} onClick={executions.next}>
                Next
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      {executions.isPending ? (
        <p role="status" className="p-4 text-sm text-ink-600">
          Loading splits…
        </p>
      ) : executions.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 p-4 text-sm text-ink-700">
          We couldn&apos;t load your splits.
          <Button type="button" variant="light-outline" onClick={() => executions.refetch()}>
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-[139px] flex-col items-center justify-center gap-1 px-4 text-center text-[#000]">
          <p className="text-lg leading-[22px]">{filter === "all" ? "No splits yet" : "No splits with this status"}</p>
          <p className="text-sm leading-5">
            {filter === "all" ? "Splits appear here once your salary is split by your rules." : "Try another filter."}
          </p>
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          <table aria-labelledby="splits-title" className="w-full min-w-[980px] text-left text-sm leading-5 text-[#171918]">
            <thead className="text-xs leading-[15px] text-[#555653]">
              <tr>
                <th scope="col" className="px-4 py-3 font-normal">Date</th>
                <th scope="col" className="px-4 py-3 font-normal">Type</th>
                <th scope="col" className="px-4 py-3 text-right font-normal">Salary</th>
                <th scope="col" className="px-4 py-3 text-right font-normal">To Wallets</th>
                <th scope="col" className="px-4 py-3 text-right font-normal">To Beneficiaries</th>
                <th scope="col" className="px-4 py-3 text-right font-normal">Remaining</th>
                <th scope="col" className="px-4 py-3 font-normal">Status</th>
                <th scope="col" className="px-4 py-3 font-normal">
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((execution) => {
                const badge = executionPresentation(execution.status)
                const date = formatDate(execution.executed_at, { timeZone })
                return (
                  <tr key={execution.id} className="border-t border-[#e4e4e4]">
                    <td className="px-4 py-3">{date}</td>
                    <td className="px-4 py-3">{triggerLabel(execution.trigger)}</td>
                    <td className="px-4 py-3 text-right">
                      <MoneyText minor={execution.salary_amount_minor} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <MoneyText minor={execution.allocated_wallets_minor} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <MoneyText minor={execution.transferred_beneficiaries_minor} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <MoneyText minor={execution.remaining_minor} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={badge.tone} label={badge.label} />
                    </td>
                    <td className="px-4 py-3">
                      <Link to={executionPath(execution.id)} className="text-blue-500 hover:underline" aria-label={`View split of ${date}`}>
                        View
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </TablePanel>
  )
}
