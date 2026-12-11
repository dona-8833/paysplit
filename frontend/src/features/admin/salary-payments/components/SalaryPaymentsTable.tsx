import { Link, useNavigate } from "react-router"

import { CopyButton } from "@/components/common/CopyButton"
import { MoneyText } from "@/components/common/MoneyText"

import { TestPayinTag } from "../../components/AdminUi"
import { DataTable, type Column } from "../../components/DataTable"
import { PaymentStatusBadge, SplitStateBadge } from "../../components/StatusBits"
import { watDateTime } from "../../lib/format"
import { salaryPaymentPath, userPath } from "../../lib/paths"
import type { SalaryPaymentRow } from "../schemas"

type Props = {
  rows: SalaryPaymentRow[] | undefined
  isPending: boolean
  isError: boolean
  error: unknown
  onRetry: () => void
  showUser?: boolean
  empty: string
}

/** Salary payments (FR-31), shared by the Salary payments page and a user's tab. */
export function SalaryPaymentsTable({ rows, isPending, isError, error, onRetry, showUser = true, empty }: Props) {
  const navigate = useNavigate()
  const columns: Column<SalaryPaymentRow>[] = [
    {
      key: "received",
      header: "Received (WAT)",
      cell: (row) => (
        <Link to={salaryPaymentPath(row.id)} className="whitespace-nowrap text-blue-600 hover:underline">
          {watDateTime(row.received_at)}
        </Link>
      ),
    },
    ...(showUser
      ? [
          {
            key: "user",
            header: "User",
            cell: (row: SalaryPaymentRow) => (
              <Link to={userPath(row.user.id)} className="hover:underline">
                {row.user.full_name}
              </Link>
            ),
          },
        ]
      : []),
    { key: "amount", header: "Amount", align: "right", cell: (row) => <MoneyText minor={row.amount_minor} className="whitespace-nowrap" /> },
    { key: "status", header: "Status", cell: (row) => <PaymentStatusBadge status={row.status} label={row.status_label} /> },
    {
      key: "split",
      header: "Split",
      cell: (row) => (
        <span className="flex flex-col items-start gap-1">
          <SplitStateBadge state={row.split_state} label={row.split_state_label} />
          {row.auto_split_skipped_reason && <span className="text-xs text-[#555653]">{row.auto_split_skipped_reason}</span>}
        </span>
      ),
    },
    {
      key: "origin",
      header: "Origin",
      cell: (row) => (row.origin === "admin_test_payin" ? <TestPayinTag /> : <span className="text-[#555653]">{row.origin_label}</span>),
    },
    { key: "reference", header: "Reference", cell: (row) => <span className="font-mono text-xs">{row.reference ?? "—"}</span> },
    {
      key: "provider",
      header: "Provider reference",
      cell: (row) => (
        <span className="flex items-center gap-1">
          <span className="font-mono text-xs">{row.provider_reference}</span>
          <CopyButton value={row.provider_reference} label="provider reference" className="p-0" />
        </span>
      ),
    },
  ]
  return (
    <DataTable
      caption="Salary payments"
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      onRowClick={(row) => navigate(salaryPaymentPath(row.id))}
      isPending={isPending}
      isError={isError}
      error={error}
      onRetry={onRetry}
      empty={<p className="text-sm text-[#555653]">{empty}</p>}
      minWidth={1040}
    />
  )
}
