import { useId, useState } from "react"
import { Link } from "react-router"

import { StatCard } from "@/components/common/StatCard"
import { FilterTabs, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { PageHeader } from "@/components/layout/AppShell"
import { useTableParams } from "@/hooks/useTableParams"
import { formatDateTime, formatMinorNaira } from "@/lib/format"
import { maskAccount } from "@/lib/mask"

import { ADMIN_PAGE_SIZE } from "../api"
import { AdminTable, type Column } from "../components/AdminTable"
import { ContentFrame, PersonCell } from "../components/AdminBits"
import { PaySalaryDialog } from "../components/PaySalaryDialog"
import { useAdminOverview, useAdminUsers, useDebouncedValue } from "../hooks"
import { testModeEnabled } from "../testMode"
import { kycText, payDayText } from "../format"
import type { AdminUserRow, KycFilter } from "../types"

const FILTERS = [
  { value: "all", label: "All" },
  { value: "verified", label: "Verified" },
  { value: "unverified", label: "Unverified" },
] as const satisfies readonly { value: KycFilter; label: string }[]

const fullName = (row: AdminUserRow) => `${row.first_name} ${row.last_name}`

function UserStats() {
  const overview = useAdminOverview()
  const data = overview.data
  const value = (n: number | undefined) => (overview.isPending ? "…" : overview.isError ? "—" : n)
  return (
    <div className="grid w-full grid-cols-1 gap-4 md:grid-cols-3">
      <StatCard title="Total Users" to="/admin/users" value={value(data?.total_users)} footer={<span>Enrolled users</span>} />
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
    </div>
  )
}

/** Admin › Manage Users (Figma "Admin / Users"). */
export function AdminUsersPage() {
  const titleId = useId()
  const table = useTableParams(FILTERS.map((option) => option.value), "all")
  const q = useDebouncedValue(table.query)
  const users = useAdminUsers({ page: table.page, q, filter: table.filter })
  const testMode = testModeEnabled(useAdminOverview().data?.test_mode)
  const [paying, setPaying] = useState<AdminUserRow | null>(null)
  const total = users.data?.total ?? 0

  const columns: Column<AdminUserRow>[] = [
    { key: "user", header: "Employee", width: "minmax(150px,1.3fr)", cell: (row) => <PersonCell name={fullName(row)} email={row.email} /> },
    { key: "country", header: "Country", width: "90px", cell: (row) => row.country ?? "—" },
    {
      key: "joined",
      header: "Date Joined",
      width: "170px",
      cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.joined_at)}</span>,
    },
    {
      key: "kyc",
      header: "KYC Verification",
      width: "minmax(130px,1fr)",
      cell: (row) => {
        const kyc = kycText(row.kyc_status)
        return (
          <span className="flex min-w-0 flex-col">
            <span className={kyc.className}>{kyc.label}</span>
            {row.kyc_method && <span className="truncate text-xs leading-5 text-[#727272]">{row.kyc_method}</span>}
          </span>
        )
      },
    },
    {
      key: "account",
      header: "Salary Account",
      width: "minmax(185px,1.3fr)",
      cell: (row) =>
        row.salary_account ? (
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{row.salary_account.bank_name}</span>
            <span className="text-xs leading-5 tracking-[0.3px] text-[#727272]">{maskAccount(row.salary_account.account_masked)} NGN</span>
          </span>
        ) : (
          <span className="text-[#727272]">No account yet</span>
        ),
    },
    { key: "paid", header: "Total Amount paid", width: "130px", cell: (row) => <span className="font-medium">{formatMinorNaira(row.total_paid_minor)}</span> },
    { key: "payday", header: "Pay date", width: "70px", cell: (row) => payDayText(row.pay_day) },
    {
      key: "salary",
      header: "Salary Amount",
      width: "120px",
      cell: (row) => <span className="font-medium">{row.salary_amount_minor === null ? "—" : formatMinorNaira(row.salary_amount_minor)}</span>,
    },
    {
      key: "action",
      header: "Action",
      width: "140px",
      align: "right",
      cell: (row) => (
        <span className="flex items-center justify-end gap-3">
          {row.paid_this_cycle ? (
            <span className="text-[#3f7a4c]">Paid</span>
          ) : (
            testMode &&
            row.salary_account &&
            row.salary_amount_minor !== null && (
              <button
                type="button"
                aria-label={`Pay test salary to ${fullName(row)}`}
                onClick={() => setPaying(row)}
                className="h-[30px] rounded-[6px] bg-blue-500 px-2.5 text-sm whitespace-nowrap text-[#fff] hover:bg-blue-600"
              >
                Pay salary
              </button>
            )
          )}
          <Link to={`/admin/users/${row.id}`} aria-label={`View ${fullName(row)}`} className="flex size-7 items-center justify-center rounded-[6px] hover:bg-[#f2f2f2]">
            <img src="/images/destinations/eye.svg" alt="" width={16} height={16} className="block size-4" />
          </Link>
        </span>
      ),
    },
  ]

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader title="Users" breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Manage Users" }]} />
      <div className="flex flex-col gap-6 px-4 md:px-9">
        <UserStats />
        <ContentFrame>
          <TablePanel
            title="All Users"
            titleId={titleId}
            tools={
              <>
                <TableSearch label="Search users by name or email" value={table.query} onChange={table.setQuery} />
                <FilterTabs label="Verification" options={FILTERS} value={table.filter} onChange={table.setFilter} />
              </>
            }
            footer={
              users.data && (
                <TableFooter
                  shown={users.data.items.length}
                  total={total}
                  page={table.page}
                  pageCount={Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE))}
                  onPageChange={table.setPage}
                />
              )
            }
          >
            <AdminTable
              labelledBy={titleId}
              columns={columns}
              rows={users.data?.items}
              rowKey={(row) => row.id}
              rowLabel={fullName}
              minWidth={1280}
              rowHeight={67}
              isPending={users.isPending}
              isError={users.isError}
              onRetry={() => void users.refetch()}
              what="users"
              empty={{ title: "No users found", message: q || table.filter !== "all" ? "Try another search or filter." : "Users appear here once they sign up." }}
            />
          </TablePanel>
        </ContentFrame>
      </div>
      {paying && paying.salary_amount_minor !== null && (
        <PaySalaryDialog user={{ id: paying.id, name: fullName(paying), amountMinor: paying.salary_amount_minor }} onClose={() => setPaying(null)} />
      )}
    </div>
  )
}
