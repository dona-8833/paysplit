import type { ReactNode } from "react"
import { Link, useParams } from "react-router"

import { EmptyState } from "@/components/common/EmptyState"
import { MoneyText } from "@/components/common/MoneyText"
import { StatCard } from "@/components/common/StatCard"
import { StatusBadge } from "@/components/common/StatusBadge"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { FormError } from "@/features/destinations/components/FormError"
import { useTimeZone } from "@/features/onboarding/hooks"
import { allocationValueText, destinationText } from "@/features/split-rules/format"
import { isApiError } from "@/lib/api-client"
import { formatDate } from "@/lib/format"

import { allocationBadge, executionBadge, receiptPath, skippedText, statusWords, transactionPath, TRIGGER_LABELS } from "./format"
import { isUnsettled, useExecution } from "./hooks"
import type { ExecutionAllocation } from "./types"

/** One split (FR-20): totals, the salary it came from, and what each rule did, in order. */
export function ExecutionDetailPage() {
  const { executionId = "" } = useParams()
  const execution = useExecution(executionId)
  const timeZone = useTimeZone()
  const crumbs = [
    { label: "Split Rules", to: "/split-rules" },
    { label: "History", to: "/splits" },
    { label: execution.data?.reference ?? "Split" },
  ]

  if (!execution.data) {
    return (
      <div className="flex w-full max-w-[1440px] flex-col">
        <PageHeader title="Split details" breadcrumbs={crumbs} />
        <div className="px-4 md:px-9">
          {execution.isError ? (
            isApiError(execution.error) && execution.error.status === 404 ? (
              <EmptyState message="We couldn't find this split">
                <Link to="/splits" className="mt-2 text-sm text-blue-500 hover:underline">
                  Back to split history
                </Link>
              </EmptyState>
            ) : (
              <FormError error={execution.error}>
                <Button type="button" variant="light-outline" className="self-start" onClick={() => execution.refetch()}>
                  Try again
                </Button>
              </FormError>
            )
          ) : (
            <p role="status" className="text-sm text-ink-600">
              Loading split…
            </p>
          )}
        </div>
      </div>
    )
  }

  const data = execution.data
  const badge = executionBadge(data.status)

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title={`Split ${data.reference}`}
        breadcrumbs={crumbs}
        description={
          <p className="flex flex-wrap items-center gap-2 text-sm leading-5 text-ink-600">
            {formatDate(data.executed_at, { timeZone })} · {TRIGGER_LABELS[data.trigger] ?? data.trigger}
            {data.pay_cycle ? ` · ${data.pay_cycle}` : ""}
            <span aria-live="polite">
              <StatusBadge tone={badge.tone} label={badge.label} />
            </span>
          </p>
        }
      />
      <div className="flex flex-col gap-5 px-4 md:px-9">
        {isUnsettled(data.status) && (
          <p className="text-sm leading-5 text-ink-600">Some transfers are still processing. This page refreshes every 15 seconds.</p>
        )}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard title="Salary" value={<MoneyText minor={data.salary_amount_minor} />} footer="Received" />
          <StatCard title="To Wallets" value={<MoneyText minor={data.allocated_wallets_minor} />} footer="Moved to wallets" />
          <StatCard title="To Beneficiaries" value={<MoneyText minor={data.transferred_beneficiaries_minor} />} footer="Sent to bank accounts" />
          <StatCard title="Pending" value={<MoneyText minor={data.pending_minor} />} footer="Still processing" />
          <StatCard title="Remaining" value={<MoneyText minor={data.remaining_minor} />} footer="Stayed in your salary account" />
        </div>

        <section aria-labelledby="source-title" className="rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-4">
          <h2 id="source-title" className="pb-3 text-lg leading-[22px] text-[#171918]">
            Salary payments split
          </h2>
          {data.source_payments.length === 0 ? (
            <p className="text-sm text-ink-600">No salary payments are linked to this split.</p>
          ) : (
            <ul className="flex flex-col text-sm leading-5">
              {data.source_payments.map((payment) => (
                <li key={payment.id} className="flex justify-between gap-4 border-t border-[#eef0f2] py-2 first:border-t-0">
                  <span>Received {formatDate(payment.confirmed_at, { timeZone })}</span>
                  <MoneyText minor={payment.amount_minor} className="font-medium" />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="allocations-title" className="flex flex-col rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
          <h2 id="allocations-title" className="px-4 pt-4 pb-3 text-lg leading-[22px] text-[#171918]">
            What each rule did
          </h2>
          {data.allocations.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-ink-600">No rules ran in this split.</p>
          ) : (
            <div className="overflow-x-auto">
              <table aria-labelledby="allocations-title" className="w-full min-w-[1040px] text-left text-sm leading-5 text-[#171918]">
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
                  {data.allocations.map((allocation) => (
                    <AllocationRow key={allocation.id} allocation={allocation} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function Tag({ children }: { children: ReactNode }) {
  return <span className="ml-2 rounded-full bg-[#f0f1f3] px-[6px] py-0.5 text-xs leading-4 text-ink-700">{children}</span>
}

function AllocationRow({ allocation }: { allocation: ExecutionAllocation }) {
  const badge = allocationBadge(allocation.status)
  const transaction = allocation.transaction
  return (
    <tr className="border-t border-[#e4e4e4] align-top">
      <td className="px-4 py-3 tabular-nums">{allocation.priority}</td>
      <td className="px-4 py-3">
        {allocation.rule_name}
        {allocation.rule_deleted && <Tag>Rule deleted</Tag>}
        <span className="block text-xs leading-4 text-ink-600">{allocationValueText(allocation.method, allocation.value)}</span>
      </td>
      <td className="px-4 py-3">
        {destinationText(allocation.destination)}
        {allocation.destination.archived && <Tag>Archived</Tag>}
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
          {allocation.status === "skipped" && <span className="text-ink-700">{skippedText(allocation)}</span>}
          {(allocation.status === "pending" || allocation.status === "failed") && (
            <span className={allocation.status === "failed" ? "text-[#a03d3d]" : "text-ink-700"}>
              Latest status: {statusWords(transaction?.status ?? allocation.status)}
              {allocation.reason_message ? `. ${allocation.reason_message}` : ""}
            </span>
          )}
          {transaction && (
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
          )}
        </div>
      </td>
    </tr>
  )
}
