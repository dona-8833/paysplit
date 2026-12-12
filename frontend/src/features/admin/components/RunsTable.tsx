import { Link, useNavigate } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"

import { DataTable, type Column } from "./DataTable"
import { RunStatusBadge } from "./StatusBits"
import { watDateTime } from "../lib/format"
import { payinPath, userPath } from "../lib/paths"
import type { PayinRunSummary } from "../payins/schemas"

type Props = {
  caption: string
  rows: PayinRunSummary[] | undefined
  isPending: boolean
  isError: boolean
  error: unknown
  onRetry: () => void
  empty: React.ReactNode
}

/** Pay-in runs: reference, user, admin, submitted, confirmed, status, created. */
export function RunsTable({ caption, rows, isPending, isError, error, onRetry, empty }: Props) {
  const navigate = useNavigate()
  const columns: Column<PayinRunSummary>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (run) => (
        <Link to={payinPath(run.id)} className="font-mono text-xs text-blue-600 hover:underline">
          {run.reference}
        </Link>
      ),
    },
    {
      key: "user",
      header: "User",
      cell: (run) => (
        <Link to={userPath(run.user.id)} className="hover:underline">
          {run.user.full_name}
        </Link>
      ),
    },
    { key: "admin", header: "Started by", cell: (run) => run.admin.full_name },
    { key: "submitted", header: "Submitted", align: "right", cell: (run) => <MoneyText minor={run.amount_submitted_minor} /> },
    {
      key: "confirmed",
      header: "Confirmed",
      align: "right",
      cell: (run) =>
        run.amount_confirmed_minor === null ? <span className="text-[#667085]">Not confirmed yet</span> : <MoneyText minor={run.amount_confirmed_minor} />,
    },
    { key: "status", header: "Status", cell: (run) => <RunStatusBadge status={run.overall_status} label={run.overall_status_label} /> },
    { key: "created", header: "Created (WAT)", cell: (run) => <span className="whitespace-nowrap">{watDateTime(run.created_at)}</span> },
  ]
  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={rows}
      rowKey={(run) => run.id}
      onRowClick={(run) => navigate(payinPath(run.id))}
      mobileCard={(run) => (
        <div className="flex flex-col gap-2 text-sm leading-5">
          <div className="flex items-start justify-between gap-3">
            <Link to={payinPath(run.id)} className="font-mono text-xs leading-5 text-blue-600 hover:underline">
              {run.reference}
            </Link>
            <RunStatusBadge status={run.overall_status} label={run.overall_status_label} />
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <Link to={userPath(run.user.id)} className="min-w-0 font-medium text-[#171918] hover:underline">
              {run.user.full_name}
            </Link>
            <MoneyText minor={run.amount_confirmed_minor ?? run.amount_submitted_minor} className="shrink-0 font-medium" />
          </div>
          <span className="text-xs text-[#555653]">
            {run.amount_confirmed_minor === null ? "Not confirmed yet · " : ""}By {run.admin.full_name} · {watDateTime(run.created_at)}
          </span>
        </div>
      )}
      isPending={isPending}
      isError={isError}
      error={error}
      onRetry={onRetry}
      empty={empty}
      minWidth={900}
    />
  )
}
