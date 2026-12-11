import { useState } from "react"
import { Link, useParams } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { StatusBadge } from "@/components/common/StatusBadge"
import { AllocationsTable } from "@/features/splits/components/AllocationsTable"
import { executionPresentation } from "@/features/splits/format"
import { TraceSection } from "@/features/transactions/components/TraceSection"
import { triggerLabel } from "@/features/transactions/labels"
import { isNotFound } from "@/lib/errors"
import { formatPayCycle } from "@/lib/format"

import { AdminPageHeader, DetailList, InlineError, Panel } from "../../components/AdminUi"
import { RequirePermission } from "../../components/IfPermitted"
import { SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { ADMIN_TIME_ZONE, watDateTime } from "../../lib/format"
import { adminKeys } from "../../lib/keys"
import { executionPath, payinPath, userPath } from "../../lib/paths"
import { getUserTrace } from "../api"
import { useUserExecution } from "../hooks"

export function ExecutionPage() {
  return (
    <RequirePermission permission="executions_read">
      <Execution />
    </RequirePermission>
  )
}

/** /admin/users/:userId/executions/:executionId: the customer split detail, read-only for support. */
function Execution() {
  const { userId = "", executionId = "" } = useParams()
  const execution = useUserExecution(userId, executionId)
  const [traceId, setTraceId] = useState<string | null>(null)
  const crumbs = [
    { label: "Users", to: "/admin/users" },
    { label: "User", to: userPath(userId, "splits") },
    { label: execution.data?.reference ?? "Split" },
  ]

  if (execution.isError) {
    return (
      <div className="flex w-full max-w-[1280px] flex-col">
        <AdminPageHeader title="Split" breadcrumbs={crumbs} />
        {isNotFound(execution.error) ? (
          <ResourceNotFound backTo="/admin/users" backLabel="Back to users" />
        ) : (
          <InlineError what="this split" error={execution.error} onRetry={() => void execution.refetch()} />
        )}
      </div>
    )
  }
  if (!execution.data) return <SectionSkeleton label="Loading split" lines={5} />
  const data = execution.data
  const badge = executionPresentation(data.status)

  return (
    <div className="flex w-full max-w-[1280px] flex-col gap-5">
      <AdminPageHeader
        title={`Split ${data.reference}`}
        breadcrumbs={crumbs}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {watDateTime(data.executed_at)} · {triggerLabel(data.trigger)}
            {data.pay_cycle ? ` · ${formatPayCycle(data.pay_cycle)}` : ""}
            <StatusBadge tone={badge.tone} label={badge.label} />
          </span>
        }
        actions={
          data.payin_run && (
            <Link to={payinPath(data.payin_run.id)} className="text-sm font-medium text-blue-600 hover:underline">
              Pay-in run {data.payin_run.reference}
            </Link>
          )
        }
      />
      <Panel id="split-totals" title="Totals">
        <DetailList
          className="lg:grid-cols-5"
          items={[
            ["Salary", <MoneyText minor={data.salary_amount_minor} />],
            ["To wallets", <MoneyText minor={data.allocated_wallets_minor} />],
            ["To beneficiaries", <MoneyText minor={data.transferred_beneficiaries_minor} />],
            ["Pending", <MoneyText minor={data.pending_minor} />],
            ["Remaining in salary account", <MoneyText minor={data.remaining_minor} />],
          ]}
        />
      </Panel>
      <section aria-labelledby="admin-allocations" className="flex flex-col rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        <h2 id="admin-allocations" className="px-4 pt-4 pb-3 text-lg leading-[22px] font-medium">
          What each rule did
        </h2>
        <AllocationsTable
          labelledBy="admin-allocations"
          allocations={data.allocations}
          renderTransaction={(transaction) => (
            <button type="button" onClick={() => setTraceId(transaction.id)} className="self-start text-left text-blue-600 hover:underline">
              Trace {transaction.reference}
            </button>
          )}
        />
      </section>
      {traceId && (
        <TraceSection
          key={traceId}
          transactionId={traceId}
          timeZone={ADMIN_TIME_ZONE}
          defaultOpen
          source={{
            queryKey: adminKeys.trace(userId, traceId),
            load: () => getUserTrace(userId, traceId),
            executionPath: (id) => executionPath(userId, id),
            transactionPath: () => null,
          }}
        />
      )}
    </div>
  )
}
