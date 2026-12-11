import { useId } from "react"
import { Link } from "react-router"

import { StatCard } from "@/components/common/StatCard"
import { TablePanel, TableSearch } from "@/components/common/TablePanel"
import { formatMinorNaira, greeting, longDateParts } from "@/lib/format"

import { AdminTable, type Column } from "../components/AdminTable"
import { AccountStatusBadge, ContentFrame, DirectionIcon, MoneyStatus, PersonCell } from "../components/AdminBits"
import { useAdminMe, useAdminOverview, useAdminUsers, useDebouncedValue, useListState, useSalaryPayments } from "../hooks"
import { kycText, shortDate } from "../format"
import type { AdminSalaryPayment, AdminUserRow } from "../types"

const fullName = (row: { first_name: string; last_name: string }) => `${row.first_name} ${row.last_name}`

const viewLink = "flex size-7 items-center justify-center rounded-[6px] hover:bg-[#f2f2f2]"

function OverviewStats() {
  const overview = useAdminOverview()
  const data = overview.data
  const value = (n: number | undefined) => (overview.isPending ? "…" : overview.isError ? "—" : n)

  return (
    <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        title="Total Users"
        to="/admin/users"
        value={value(data?.total_users)}
        footer={
          <>
            <span>Enrolled users</span>
            <span className="text-blue-500">Browse/view all</span>
          </>
        }
      />
      <StatCard
        title="Verified Users"
        to="/admin/users?type=verified"
        value={value(data?.verified_users)}
        footer={data && <span>{Math.round(data.verification_rate_percent)}% verification rate</span>}
      />
      <StatCard
        title="Pending Verification"
        to="/admin/users?type=unverified"
        value={value(data?.pending_verification)}
        footer={<span>Pending compliance ID review</span>}
      />
      <StatCard
        title="Total Salary Paid"
        value={overview.isPending ? "…" : data ? formatMinorNaira(data.salary_paid_minor) : "—"}
        footer={data && <span>Paid to {data.salary_paid_user_count.toLocaleString("en-US")} users</span>}
      />
    </div>
  )
}

const USER_COLUMNS: Column<AdminUserRow>[] = [
  { key: "user", header: "Employee", width: "minmax(180px,1.6fr)", cell: (row) => <PersonCell name={fullName(row)} email={row.email} /> },
  { key: "joined", header: "Joined", width: "110px", cell: (row) => <span className="whitespace-nowrap">{shortDate(row.joined_at)}</span> },
  { key: "kyc", header: "Verification", width: "110px", cell: (row) => kycText(row.kyc_status).label },
  { key: "status", header: "Status", width: "80px", cell: (row) => <AccountStatusBadge status={row.status} /> },
  {
    key: "action",
    header: "Action",
    width: "56px",
    align: "right",
    cell: (row) => (
      <Link to={`/admin/users/${row.id}`} aria-label={`View ${fullName(row)}`} className={viewLink}>
        <img src="/images/destinations/eye.svg" alt="" width={16} height={16} className="block size-4" />
      </Link>
    ),
  },
]

const PAYMENT_COLUMNS: Column<AdminSalaryPayment>[] = [
  {
    key: "user",
    header: "Employee",
    width: "minmax(190px,1.6fr)",
    cell: (row) => (
      <span className="flex min-w-0 items-center gap-3">
        <DirectionIcon direction="in" />
        <PersonCell name={row.user.name} email={row.user.email} />
      </span>
    ),
  },
  { key: "ref", header: "Pay ID", width: "minmax(110px,1fr)", cell: (row) => <span className="block truncate">{row.reference}</span> },
  { key: "status", header: "Status", width: "100px", cell: (row) => <MoneyStatus status={row.display_status} /> },
  {
    key: "amount",
    header: "Amount",
    width: "120px",
    align: "right",
    cell: (row) => <span className="whitespace-nowrap text-[#3f7a4c]">{formatMinorNaira(row.amount_minor)}</span>,
  },
]

function RecentUsers() {
  const titleId = useId()
  const list = useListState("all")
  const q = useDebouncedValue(list.query)
  const users = useAdminUsers({ page: 1, q })

  return (
    <TablePanel
      title="Recent Users"
      titleId={titleId}
      tools={<TableSearch label="Search users" value={list.query} onChange={list.setQuery} />}
      footer={
        <div className="flex min-h-[52px] items-center justify-between gap-3 px-3">
          <p className="text-sm text-[#555653]">
            {users.data ? `Showing ${users.data.items.length} of ${users.data.total.toLocaleString("en-US")} users` : ""}
          </p>
          <Link to="/admin/users" className="text-sm text-blue-500 hover:underline">
            View Full List ›
          </Link>
        </div>
      }
    >
      <AdminTable
        labelledBy={titleId}
        columns={USER_COLUMNS}
        rows={users.data?.items}
        rowKey={(row) => row.id}
        rowLabel={fullName}
        minWidth={560}
        rowHeight={65}
        isPending={users.isPending}
        isError={users.isError}
        onRetry={() => void users.refetch()}
        what="recent users"
        empty={{ title: "No users found", message: q ? "Try another search." : "New sign-ups will appear here." }}
      />
    </TablePanel>
  )
}

function RecentPayments() {
  const titleId = useId()
  const list = useListState("all")
  const q = useDebouncedValue(list.query)
  const payments = useSalaryPayments({ page: 1, q })

  return (
    <TablePanel
      title="Recent Salary payment"
      titleId={titleId}
      tools={<TableSearch label="Search salary payments" value={list.query} onChange={list.setQuery} />}
      footer={
        <p className="flex min-h-[52px] items-center px-3 text-sm text-[#555653]">
          {payments.data ? `Showing ${payments.data.items.length} of ${payments.data.total.toLocaleString("en-US")} payments` : ""}
        </p>
      }
    >
      <AdminTable
        labelledBy={titleId}
        columns={PAYMENT_COLUMNS}
        rows={payments.data?.items}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.reference}
        minWidth={560}
        rowHeight={67}
        selectable={false}
        isPending={payments.isPending}
        isError={payments.isError}
        onRetry={() => void payments.refetch()}
        what="salary payments"
        empty={{ title: "No salary payments yet", message: q ? "Try another search." : "Salary that arrives will appear here." }}
      />
    </TablePanel>
  )
}

/** Admin › Overview (Figma "Admin / Overview"). */
export function AdminOverviewPage() {
  const me = useAdminMe().data
  const now = new Date()
  const { weekday, rest } = longDateParts(now)

  return (
    <div className="flex w-full max-w-[1440px] flex-col gap-8 px-4 py-6 md:px-9">
      <div className="flex flex-col gap-2 md:px-4">
        <h1 className="font-arimo text-[32px] leading-10 text-[#000]">
          {greeting(now)}
          {me ? `, ${me.first_name}!` : "!"}
        </h1>
        <p className="text-base text-[#555653]">
          <span className="font-semibold text-[#171918]">{weekday},</span> {rest}
        </p>
      </div>
      <OverviewStats />
      <ContentFrame className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <RecentUsers />
        <RecentPayments />
      </ContentFrame>
    </div>
  )
}
