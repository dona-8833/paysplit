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
      isPending={isPending}
      isError={isError}
      error={error}
      onRetry={onRetry}
      empty={empty}
      minWidth={900}
    />
  )
}
