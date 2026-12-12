import { useId, useState, type ReactNode } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ChevronRight, CircleDollarSign, Eye, Search, Upload } from "lucide-react"
import { Link } from "react-router"
import { cn } from "cn"

import { MoneyText } from "@/components/common/MoneyText"

import { AccountStatusBadge, InlineError } from "../../components/AdminUi"
import { RequirePermission } from "../../components/IfPermitted"
import { PaymentStatusBadge } from "../../components/StatusBits"
import { useAdminMe } from "../../auth/hooks"
import { useDebouncedValue } from "../../lib/debounce"
import { ADMIN_TIME_ZONE } from "../../lib/format"
import { greeting, longDate } from "../greeting"
import { adminKeys } from "../../lib/keys"
import { useAdminPageMeta } from "../../lib/page-meta"
import { salaryPaymentPath, userPath } from "../../lib/paths"
import { usePermission } from "../../lib/permissions"
import { listSalaryPayments } from "../../salary-payments/api"
import { listUsers } from "../../users/api"
import { useOverview } from "../hooks"
import type { AdminOverview } from "../schemas"

/** Rows in each "recent" table. */
const RECENT = 7

const count = (value: number) => value.toLocaleString("en-NG")
const plural = (value: number, word: string) => `${count(value)} ${word}${value === 1 ? "" : "s"}`

/** /admin (FR-30, Figma "Admin Dashboard"): a greeting, four counts, recent users and recent salary payments. */
export function OverviewPage() {
  return (
    <RequirePermission permission="overview_read">
      <Overview />
    </RequirePermission>
  )
}

function Overview() {
  useAdminPageMeta("Overview")
  const me = useAdminMe().data
  const overview = useOverview()
  const [weekday, date] = longDate()
  const canUsers = usePermission("users_read")
  const canPayments = usePermission("salary_payments_read")

  return (
    <div className="flex w-full flex-col">
      <div className="flex flex-col gap-2 px-1 pb-8 sm:px-4">
        <h1 className="text-[28px] leading-[1.2] font-normal tracking-[-0.01em] text-[#000] sm:text-[36px]">
          {greeting()}
          {me?.first_name ? `, ${me.first_name}` : ""}!
        </h1>
        <p className="text-base leading-6 text-[#555653]">
          <span className="font-medium text-[#000]">{weekday},</span> {date}
        </p>
      </div>

      {overview.isError ? (
        <InlineError what="the overview" error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <Stats data={overview.data} />
      )}

      {(canUsers || canPayments) && (
        <div
          className={cn(
            "mt-6 grid gap-4 sm:rounded-[24px] sm:border sm:border-[#ececec] sm:bg-[#fff] sm:p-4",
            canUsers && canPayments && "xl:grid-cols-2",
          )}
        >
          {canUsers && <RecentUsers />}
          {canPayments && <RecentPayments />}
        </div>
      )}
    </div>
  )
}

function Stats({ data }: { data: AdminOverview | undefined }) {
  const canUsers = usePermission("users_read")
  const canPayments = usePermission("salary_payments_read")
  const users = data?.users
  const pending = users?.by_kyc_status.pending_review ?? 0
  const rate = users && users.total > 0 ? Math.round((users.verified / users.total) * 100) : 0
  const paidTo = data?.salary.confirmed_users

  return (
    <section aria-label="Summary" aria-busy={!data} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4 xl:gap-5">
      <StatCard
        wide
        label="Total Users"
        value={users && count(users.total)}
        to={canUsers ? "/admin/users" : undefined}
        note={
          <span className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span>Enrolled Employees</span>
            {canUsers && <span className="text-blue-500 underline-offset-2 group-hover:underline">Browse/view all</span>}
          </span>
        }
      />
      <StatCard
        label="Verified Users"
        value={users && count(users.verified)}
        to={canUsers ? "/admin/users?verification=verified" : undefined}
        note={`${rate}% verification rate`}
      />
      <StatCard
        label="Pending Verification"
        value={users && count(pending)}
        to={canUsers ? "/admin/users?kyc_status=pending_review" : undefined}
        note="Pending compliance ID review"
      />
      <StatCard
        wide
        label="Total Salary Paid"
        value={data && <MoneyText whole minor={data.salary.confirmed_total_minor} />}
        to={canPayments ? "/admin/salary-payments?status=confirmed" : undefined}
        note={paidTo === undefined ? `${plural(data?.salary.confirmed_count ?? 0, "payment")} confirmed` : `disbursed to ${plural(paidTo, "employee")}`}
      />
    </section>
  )
}

function StatCard({ label, value, note, to, wide = false }: { label: string; value: ReactNode; note: ReactNode; to?: string; wide?: boolean }) {
  const body = (
    <>
      <span className="flex items-start justify-between gap-2 text-[15px] leading-5 text-[#171918] sm:items-center sm:text-lg sm:leading-6">
        {label}
        {to && <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-[#171918] sm:size-5" />}
      </span>
      <span className="mt-auto flex flex-col gap-1 pt-4 sm:gap-1.5 sm:pt-8">
        {value === undefined ? (
          <span aria-hidden="true" className="block h-8 w-20 animate-pulse sm:h-9 rounded-[8px] bg-[#dcebf7]" />
        ) : (
          <span className="text-2xl leading-8 font-semibold break-words text-[#171918] sm:text-[32px] sm:leading-10">{value}</span>
        )}
        <span className="text-xs leading-4 text-[#555653] sm:text-sm sm:leading-5">{note}</span>
      </span>
    </>
  )
  const className =
    cn("group flex min-h-[124px] min-w-0 flex-col rounded-[16px] bg-[linear-gradient(180deg,#eaf5fe_0%,#f6fbff_70%,#fafcff_100%)] px-4 pt-4 pb-3.5 outline-none sm:min-h-[162px] sm:rounded-[20px] sm:px-5 sm:pt-5 sm:pb-4", wide && "max-sm:col-span-2")
  return to ? (
    <Link to={to} className={cn(className, "transition-shadow hover:shadow-[0_0_0_1px_#cfe6f8] focus-visible:ring-2 focus-visible:ring-blue-500")}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

/** A grey card with a title and search box, holding a white table, and a footer. */
function RecentPanel({
  title,
  search,
  onSearch,
  footer,
  children,
}: {
  title: string
  search: string
  onSearch: (value: string) => void
  footer: ReactNode
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={`${id}-title`} className="flex min-w-0 flex-col rounded-[20px] border border-[#ececec] bg-[#f7f7f7] p-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-1.5 pr-1 pl-3 sm:pl-4">
        <h2 id={`${id}-title`} className="text-base leading-6 font-normal whitespace-nowrap text-[#000] sm:text-lg">
          {title}
        </h2>
        <label className="flex h-10 w-[128px] shrink-0 sm:w-[146px] items-center gap-2 rounded-[12px] border border-[#e1e1e1] px-3 focus-within:border-blue-500 focus-within:bg-[#fff]">
          <Search aria-hidden="true" className="size-[18px] shrink-0 text-[#8a8a8a]" />
          <span className="sr-only">Search {title.toLowerCase()}</span>
          <input
            type="search"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Search"
            maxLength={100}
            className="w-full min-w-0 bg-transparent text-sm text-[#171918] outline-none placeholder:text-[#8a8a8a] [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
      </div>
      <div className="mt-1 overflow-hidden rounded-[16px] border border-[#e6e6e6] bg-[#fff]">{children}</div>
      <div className="flex items-center justify-between gap-3 px-2 pt-3 pb-1.5 text-[13px] leading-5 sm:text-sm">{footer}</div>
    </section>
  )
}

function Footer({ shown, total, noun, to, link }: { shown: number; total: number | undefined; noun: string; to: string; link: string }) {
  return (
    <>
      <span className="text-[#555653]">{total === undefined ? `Showing ${shown} ${noun}` : `Showing ${count(shown)} of ${count(total)} ${noun}`}</span>
      <Link to={to} className="flex shrink-0 items-center gap-0.5 text-blue-500 hover:underline">
        {link}
        <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    </>
  )
}

const th = "h-11 px-3 text-left text-[13px] leading-4 font-normal whitespace-nowrap text-[#555653] first:pl-4 last:pr-4"
const td = "h-[65px] px-3 align-middle whitespace-nowrap first:pl-4 last:pr-4"

type LoadState = { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }

function Person({ name, email }: { name: string; email?: string | null }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-sm leading-5 text-[#171918]">{name}</span>
      {email && <span className="truncate text-xs leading-4 text-[#8a8a8a]">{email}</span>}
    </span>
  )
}

function StateText({ query, what, empty }: { query: LoadState; what: string; empty: string }) {
  if (query.isPending) return <span role="status">Loading {what}…</span>
  if (query.isError) return <InlineError what={what} error={query.error} onRetry={() => void query.refetch()} />
  return <>{empty}</>
}

const joined = (value: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: ADMIN_TIME_ZONE, month: "short", day: "numeric", year: "numeric" }).format(new Date(value))

function RecentUsers() {
  const [search, setSearch] = useState("")
  const q = useDebouncedValue(search.trim())
  const users = useQuery({
    queryKey: adminKeys.users({ recent: true, q }),
    queryFn: () => listUsers({ q, sort: "-created_at" }, null, RECENT),
    placeholderData: keepPreviousData,
  })
  const rows = users.data?.items ?? []
  const empty = q ? "No users match your search." : "No users yet."
  return (
    <RecentPanel
      title="Recent Users"
      search={search}
      onSearch={setSearch}
      footer={<Footer shown={rows.length} total={users.data?.total_estimate} noun="users" to="/admin/users" link="View Full List" />}
    >
      <table className="w-full table-fixed border-collapse max-md:hidden">
        <caption className="sr-only">Recent users</caption>
        <colgroup>
          <col className="w-[40%]" />
          <col className="w-[19%]" />
          <col className="w-[16%]" />
          <col className="w-[14%]" />
          <col className="w-[11%]" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={th}>Employee</th>
            <th scope="col" className={th}>Joined</th>
            <th scope="col" className={th}>Verification</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={cn(th, "text-center")}>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-4 py-6 text-sm text-[#555653]">
                <StateText query={users} what="users" empty={empty} />
              </td>
            </tr>
          ) : (
            rows.map((user) => (
              <tr key={user.id} className="border-t border-[#ececec]">
                <td className={td}>
                  <Person name={user.full_name} email={user.email} />
                </td>
                <td className={cn(td, "text-sm text-[#171918]")}>{joined(user.created_at)}</td>
                <td className={cn(td, "text-sm text-[#171918]")}>{user.verification === "verified" ? "Verified" : "Unverified"}</td>
                <td className={td}>
                  <AccountStatusBadge status={user.account_status} />
                </td>
                <td className={cn(td, "text-center")}>
                  <ViewLink to={userPath(user.id)} label={`View ${user.full_name}`} icon={<Eye className="size-5" />} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <ul aria-label="Recent users" className="md:hidden">
        {rows.length === 0 ? (
          <li className="px-4 py-6 text-sm text-[#555653]">
            <StateText query={users} what="users" empty={empty} />
          </li>
        ) : (
          rows.map((user) => (
            <li key={user.id} className="flex items-center gap-2 border-[#ececec] px-3 py-3 not-first:border-t sm:px-4">
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Person name={user.full_name} email={user.email} />
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#555653]">
                  <AccountStatusBadge status={user.account_status} />
                  <span>
                    {user.verification === "verified" ? "Verified" : "Unverified"} · Joined {joined(user.created_at)}
                  </span>
                </span>
              </span>
              <ViewLink to={userPath(user.id)} label={`View ${user.full_name}`} icon={<Eye className="size-5" />} />
            </li>
          ))
        )}
      </ul>
    </RecentPanel>
  )
}

function RecentPayments() {
  const [search, setSearch] = useState("")
  const q = useDebouncedValue(search.trim())
  const payments = useQuery({
    queryKey: adminKeys.salaryPayments({ recent: true, q }),
    queryFn: () => listSalaryPayments({ q }, null, RECENT),
    placeholderData: keepPreviousData,
  })
  const rows = payments.data?.items ?? []
  const empty = q ? "No payments match your search." : "No salary payments yet."
  return (
    <RecentPanel
      title="Recent Salary payment"
      search={search}
      onSearch={setSearch}
      footer={<Footer shown={rows.length} total={payments.data?.total_estimate} noun="payments" to="/admin/salary-payments" link="View Full Ledger" />}
    >
      <table className="w-full table-fixed border-collapse max-md:hidden">
        <caption className="sr-only">Recent salary payments</caption>
        <colgroup>
          <col className="w-[38%]" />
          <col className="w-[20%]" />
          <col className="w-[17%]" />
          <col className="w-[16%]" />
          <col className="w-[9%]" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={th}>Employee</th>
            <th scope="col" className={th}>Pay ID</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th}>Amount</th>
            <th scope="col" className={cn(th, "text-center")}>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-4 py-6 text-sm text-[#555653]">
                <StateText query={payments} what="salary payments" empty={empty} />
              </td>
            </tr>
          ) : (
            rows.map((payment) => {
              const payId = payment.reference ?? payment.provider_reference
              return (
                <tr key={payment.id} className="border-t border-[#ececec]">
                  <td className={td}>
                    <span className="flex min-w-0 items-center gap-3">
                      <PaymentIcon />
                      <Person name={payment.user.full_name} email={payment.user.email} />
                    </span>
                  </td>
                  <td className={cn(td, "truncate text-sm text-[#171918]")} title={payId}>
                    {payId}
                  </td>
                  <td className={td}>
                    <PaymentStatusBadge status={payment.status} label={payment.status_label} />
                  </td>
                  <td className={cn(td, "text-sm text-blue-500 tabular-nums")}>
                    <MoneyText whole minor={payment.amount_minor} />
                  </td>
                  <td className={cn(td, "text-center")}>
                    <ViewLink to={salaryPaymentPath(payment.id)} label={`Open payment ${payId} for ${payment.user.full_name}`} icon={<Upload className="size-[18px]" />} />
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
      <ul aria-label="Recent salary payments" className="md:hidden">
        {rows.length === 0 ? (
          <li className="px-4 py-6 text-sm text-[#555653]">
            <StateText query={payments} what="salary payments" empty={empty} />
          </li>
        ) : (
          rows.map((payment) => (
            <li key={payment.id} className="flex items-center gap-2.5 border-[#ececec] px-3 py-3 not-first:border-t sm:gap-3 sm:px-4">
              <PaymentIcon />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <Person name={payment.user.full_name} email={payment.user.email} />
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm text-blue-500 tabular-nums">
                    <MoneyText whole minor={payment.amount_minor} />
                  </span>
                  <PaymentStatusBadge status={payment.status} label={payment.status_label} />
                </span>
              </span>
              <ViewLink to={salaryPaymentPath(payment.id)} label={`Open payment for ${payment.user.full_name}`} icon={<Upload className="size-[18px]" />} />
            </li>
          ))
        )}
      </ul>
    </RecentPanel>
  )
}

function PaymentIcon() {
  return (
    <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-[6px] bg-[#f2f8fd] text-blue-500">
      <CircleDollarSign className="size-4" />
    </span>
  )
}

function ViewLink({ to, label, icon }: { to: string; label: string; icon: ReactNode }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] text-[#3a3a3a] hover:bg-[#f2f4f7] focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
    >
      <span aria-hidden="true">{icon}</span>
    </Link>
  )
}
