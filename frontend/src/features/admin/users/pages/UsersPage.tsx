import { useEffect, useId, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Eye } from "lucide-react"
import { Link } from "react-router"
import { cn } from "cn"

import { FilterTabs, TableEmpty, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { MoneyText } from "@/components/common/MoneyText"
import { Button } from "@/components/ui/button"
import { rowDateTime } from "@/features/transactions/rows"

import { InlineError } from "../../components/AdminUi"
import { IfPermitted, RequirePermission } from "../../components/IfPermitted"
import { StatCard } from "../../components/StatCard"
import { useDebouncedValue } from "../../lib/debounce"
import { ADMIN_TIME_ZONE } from "../../lib/format"
import { adminKeys } from "../../lib/keys"
import { newPayinPath, userPath } from "../../lib/paths"
import { usePermission } from "../../lib/permissions"
import { useUrlFilters } from "../../lib/url-filters"
import { useOverview } from "../../overview/hooks"
import { listUsersPage } from "../api"
import { Frame, UsersHeader } from "../components/ManageUi"
import { countryName, ordinal } from "../manage-format"
import { KYC_STATUSES, type AdminUserRow } from "../schemas"

const PAGE_SIZE = 10
const KEYS = ["q", "verification", "kyc_status", "salary_account_status", "payin_eligible", "account_status", "sort", "page"] as const
const SHOW = [
  { value: "all", label: "All" },
  { value: "verified", label: "Verified" },
  { value: "unverified", label: "Unverified" },
] as const

const joinedDate = (value: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: ADMIN_TIME_ZONE, month: "short", day: "numeric", year: "numeric" }).format(new Date(value))

const count = (value: number) => value.toLocaleString("en-NG")

export function UsersPage() {
  return (
    <RequirePermission permission="users_read">
      <Users />
    </RequirePermission>
  )
}

/** /admin/users (FR-30, Figma "Manage Users"): counts, then every employee with search and pages. */
function Users() {
  const titleId = useId()
  const { values, set, clear } = useUrlFilters(KEYS)
  const [text, setText] = useState(values.q ?? "")
  const debounced = useDebouncedValue(text, 300).trim()
  const q = debounced.length >= 2 ? debounced : undefined
  const page = Math.max(1, Number(values.page) || 1)
  const filters = {
    q,
    verification: values.verification,
    kyc_status: values.kyc_status,
    salary_account_status: values.salary_account_status,
    payin_eligible: values.payin_eligible,
    account_status: values.account_status,
    sort: values.sort,
  }
  const users = useQuery({
    queryKey: adminKeys.users({ ...filters, page, size: PAGE_SIZE }),
    queryFn: () => listUsersPage(filters, page, PAGE_SIZE),
    placeholderData: keepPreviousData,
  })
  const overview = useOverview()
  const canOverview = usePermission("overview_read")
  const rows = users.data?.items ?? []
  const total = users.data?.total_estimate ?? rows.length
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const stats = overview.data?.users
  const rate = stats && stats.total > 0 ? Math.round((stats.verified / stats.total) * 100) : 0
  const extra = [
    values.kyc_status && `KYC: ${KYC_STATUSES.find((status) => status.value === values.kyc_status)?.label ?? values.kyc_status}`,
    values.salary_account_status && `Salary account: ${values.salary_account_status}`,
    values.payin_eligible && (values.payin_eligible === "true" ? "Pay-in eligible" : "Not pay-in eligible"),
    values.account_status && `Account: ${values.account_status}`,
  ].filter(Boolean) as string[]

  // The settled search goes into the URL with the other filters, back on page 1.
  useEffect(() => {
    if ((values.q ?? undefined) !== q) set({ q: q ?? null, page: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  return (
    <div className="flex w-full flex-col">
      <UsersHeader metaTitle="Users" crumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Manage Users" }]} />

      {canOverview && (
        <section aria-label="Summary" className="grid grid-cols-2 gap-3 pb-6 sm:gap-4 lg:grid-cols-3 lg:gap-5">
          <StatCard wide label="Total Users" value={stats && count(stats.total)} note="Enrolled Employees" to="/admin/users" />
          <StatCard
            label="Verified Users"
            value={stats && count(stats.verified)}
            note={`${rate}% verification rate`}
            to="/admin/users?verification=verified"
          />
          <StatCard
            label="Pending Verification"
            value={stats && count(stats.by_kyc_status.pending_review ?? 0)}
            note="Pending compliance ID review"
            to="/admin/users?kyc_status=pending_review"
          />
        </section>
      )}

      <Frame>
        <TablePanel
          title="All Employee"
          titleId={titleId}
          tools={
            <>
              <TableSearch label="Search employees" value={text} onChange={setText} />
              <FilterTabs
                label="Show"
                options={SHOW}
                value={(values.verification as "verified" | "unverified" | undefined) ?? "all"}
                onChange={(next) => set({ verification: next === "all" ? null : next, page: null })}
              />
            </>
          }
          footer={
            rows.length > 0 ? (
              <TableFooter noun="employees" shown={rows.length} total={total} page={Math.min(page, pageCount)} pageCount={pageCount} onPageChange={(next) => set({ page: next === 1 ? null : String(next) })} />
            ) : undefined
          }
        >
          {extra.length > 0 && (
            <p className="flex flex-wrap items-center gap-2 border-b border-[#ececec] px-4 py-2.5 text-sm text-[#555653]">
              Filtered by {extra.join(", ")}
              <button
                type="button"
                onClick={() => {
                  setText("")
                  clear()
                }}
                className="text-blue-500 hover:underline"
              >
                Clear
              </button>
            </p>
          )}
          {users.isPending ? (
            <div role="status" aria-label="Loading employees" className="flex flex-col gap-2 p-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-12 animate-pulse rounded-[8px] bg-[#f2f2f2]" />
              ))}
            </div>
          ) : users.isError && rows.length === 0 ? (
            <div className="p-4">
              <InlineError what="the users" error={users.error} onRetry={() => void users.refetch()} />
            </div>
          ) : rows.length === 0 ? (
            <TableEmpty title={q || extra.length || values.verification ? "No matching employees" : "No employees yet"} message={q || extra.length || values.verification ? "Try another search or filter." : "Customers appear here once they sign up."} />
          ) : (
            <>
              <EmployeeTable rows={rows} labelledBy={titleId} />
              <ul aria-label="Employees" className="md:hidden">
                {rows.map((user) => (
                  <EmployeeCard key={user.id} user={user} />
                ))}
              </ul>
            </>
          )}
        </TablePanel>
      </Frame>
    </div>
  )
}

const th = "h-[45px] px-3 text-left text-[13px] leading-4 font-normal whitespace-nowrap text-[#555653] first:pl-3 last:pr-4"
const td = "h-[67px] px-3 align-middle text-sm leading-5 text-[#171918] first:pl-3 last:pr-4"

function KycCell({ user }: { user: AdminUserRow }) {
  const verified = user.verification === "verified"
  return (
    <span className="flex flex-col gap-0.5">
      <span className={verified ? "text-[#0f9d3a]" : "text-[#b26b00]"}>{verified ? "Verified" : user.kyc_status_label || "Unverified"}</span>
      {user.kyc_method_label && <span className="text-xs leading-4 text-[#8a8a8a]">{user.kyc_method_label}</span>}
    </span>
  )
}

function SalaryAccountCell({ user }: { user: AdminUserRow }) {
  if (!user.salary_account) return <span className="text-[#8a8a8a]">No account yet</span>
  return (
    <span className="flex flex-col gap-0.5">
      <span className="break-words md:whitespace-nowrap">{user.salary_account.bank_name} / PaySplit</span>
      <span className="text-xs leading-4 text-[#8a8a8a] tabular-nums">
        {user.salary_account.account_number_masked} {user.salary_account.currency}
      </span>
    </span>
  )
}

/** "Paid" once this cycle's salary is in; otherwise "Pay salary" (an admin test pay-in) when allowed. */
function PayCell({ user }: { user: AdminUserRow }) {
  if (user.paid_this_cycle) return <span className="text-sm text-[#0f9d3a]">Paid</span>
  if (!user.payin.eligible) {
    return (
      <span className="text-right text-xs leading-4 whitespace-nowrap text-[#555653]" title={user.payin.reason ?? undefined}>
        Not eligible
        {user.payin.reason && <span className="sr-only">: {user.payin.reason}</span>}
      </span>
    )
  }
  return (
    <IfPermitted permission="payins_create">
      <Button asChild variant="brand" className="h-[30px] rounded-[8px] px-2.5 text-sm font-normal whitespace-nowrap">
        <Link to={newPayinPath(user.id)} aria-label={`Pay salary to ${user.full_name}`}>
          Pay salary
        </Link>
      </Button>
    </IfPermitted>
  )
}

function ViewUser({ user }: { user: AdminUserRow }) {
  return (
    <Link
      to={userPath(user.id)}
      aria-label={`View ${user.full_name}`}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] text-[#3a3a3a] hover:bg-[#f2f4f7] focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
    >
      <Eye aria-hidden="true" className="size-5" />
    </Link>
  )
}

function money(minor: number | null | undefined) {
  return minor === null || minor === undefined ? <span className="text-[#8a8a8a]">—</span> : <MoneyText whole minor={minor} />
}

function EmployeeTable({ rows, labelledBy }: { rows: AdminUserRow[]; labelledBy: string }) {
  return (
    <div className="overflow-x-auto max-md:hidden">
      <table aria-labelledby={labelledBy} className="w-full min-w-[1180px] border-collapse">
        <thead>
          <tr>
            <th scope="col" className={th}>Employee</th>
            <th scope="col" className={th}>Country</th>
            <th scope="col" className={th}>Date Joined</th>
            <th scope="col" className={th}>KYC Verification</th>
            <th scope="col" className={th}>Salary Account</th>
            <th scope="col" className={th}>Total Amount paid</th>
            <th scope="col" className={th}>Pay date</th>
            <th scope="col" className={th}>Salary Amount</th>
            <th scope="col" className={cn(th, "text-center")}>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((user) => (
            <tr key={user.id} className="border-t border-[#ececec]">
              <td className={cn(td, "max-w-[150px]")}>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <Link to={userPath(user.id)} className="truncate hover:text-blue-600 hover:underline">
                    {user.full_name}
                  </Link>
                  <span className="truncate text-xs leading-4 text-[#8a8a8a]" title={user.email}>
                    {user.email}
                  </span>
                </span>
              </td>
              <td className={td}>{countryName(user.country_code)}</td>
              <td className={cn(td, "whitespace-nowrap")}>{rowDateTime(user.created_at, ADMIN_TIME_ZONE)}</td>
              <td className={td}>
                <KycCell user={user} />
              </td>
              <td className={td}>
                <SalaryAccountCell user={user} />
              </td>
              <td className={cn(td, "tabular-nums")}>{money(user.total_paid_minor)}</td>
              <td className={td}>{user.salary_day ? ordinal(user.salary_day) : <span className="text-[#8a8a8a]">—</span>}</td>
              <td className={cn(td, "tabular-nums")}>{money(user.monthly_salary_minor)}</td>
              <td className={td}>
                <span className="flex items-center justify-end gap-3">
                  <PayCell user={user} />
                  <ViewUser user={user} />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function EmployeeCard({ user }: { user: AdminUserRow }) {
  return (
    <li className="flex flex-col gap-2.5 border-[#ececec] px-3 py-3.5 not-first:border-t">
      <span className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col gap-0.5">
          <Link to={userPath(user.id)} className="truncate text-sm text-[#171918] hover:underline">
            {user.full_name}
          </Link>
          <span className="truncate text-xs text-[#8a8a8a]">{user.email}</span>
        </span>
        <ViewUser user={user} />
      </span>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs leading-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-[#8a8a8a]">KYC</dt>
          <dd className="text-sm">
            <KycCell user={user} />
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[#8a8a8a]">Salary account</dt>
          <dd className="text-sm">
            <SalaryAccountCell user={user} />
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[#8a8a8a]">Total paid</dt>
          <dd className="text-sm tabular-nums">{money(user.total_paid_minor)}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[#8a8a8a]">Salary · pay date</dt>
          <dd className="text-sm tabular-nums">
            {money(user.monthly_salary_minor)} · {user.salary_day ? ordinal(user.salary_day) : "—"}
          </dd>
        </div>
      </dl>
      <span className="flex items-center justify-between gap-2 text-xs text-[#8a8a8a]">
        <span className="min-w-0">
          {countryName(user.country_code)} · Joined {joinedDate(user.created_at)}
        </span>
        <PayCell user={user} />
      </span>
    </li>
  )
}
