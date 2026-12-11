import { useParams } from "react-router"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { MoneyText } from "@/components/common/MoneyText"
import { StatCard } from "@/components/common/StatCard"
import { StatusBadge } from "@/components/common/StatusBadge"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { FormError } from "@/features/destinations/components/FormError"
import { useTimeZone } from "@/features/onboarding/hooks"
import { isNotFound } from "@/lib/errors"
import { formatDate } from "@/lib/format"

import { triggerLabel } from "@/features/transactions/labels"

import { AllocationsTable } from "./components/AllocationsTable"
import { executionPresentation } from "./format"
import { isUnsettled, useExecution } from "./hooks"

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
            isNotFound(execution.error) ? (
              <ResourceNotFound backTo="/splits" backLabel="Back to split history" />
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
  const badge = executionPresentation(data.status)

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title={`Split ${data.reference}`}
        breadcrumbs={crumbs}
        description={
          <p className="flex flex-wrap items-center gap-2 text-sm leading-5 text-ink-600">
            {formatDate(data.executed_at, { timeZone })} · {triggerLabel(data.trigger)}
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
          <AllocationsTable labelledBy="allocations-title" allocations={data.allocations} />
        </section>
      </div>
    </div>
  )
}
