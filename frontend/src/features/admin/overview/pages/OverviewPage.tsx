import type { ReactNode } from "react"
import { RefreshCw } from "lucide-react"
import { Link } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { Button } from "@/components/ui/button"

import { AdminPageHeader, Panel, QueryBoundary } from "../../components/AdminUi"
import { RequirePermission } from "../../components/IfPermitted"
import { NoRunsYet } from "../../components/NoRunsYet"
import { RunsTable } from "../../components/RunsTable"
import { humanize, watDateTime } from "../../lib/format"
import { useOverview } from "../hooks"
import type { AdminOverview } from "../schemas"

function Stat({
  label,
  value,
  secondary,
  to,
  wide = false,
  children,
}: {
  label: string
  value: ReactNode
  secondary?: ReactNode
  to?: string
  /** Full width on phones, where the others sit two to a row. */
  wide?: boolean
  children?: ReactNode
}) {
  const body = (
    <>
      <span className="text-sm text-[#555653]">{label}</span>
      <span className="text-2xl leading-8 font-semibold break-words text-[#171918] sm:text-[28px] sm:leading-9">{value}</span>
      {secondary && <span className="text-sm text-[#555653]">{secondary}</span>}
      {children}
    </>
  )
  const className = `flex min-w-0 flex-col gap-1 rounded-[20px] border border-[#e4e4e4] bg-[linear-gradient(180deg,#eaf6ff_0%,#fff_100%)] p-4 sm:p-5 ${wide ? "col-span-2 sm:col-span-1" : ""}`
  return to ? (
    <Link to={to} className={`${className} hover:border-blue-300`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

const count = (value: number) => value.toLocaleString("en-NG")

/** /admin (FR-30): who is on PaySplit, the salary that went through it, and admin test pay-ins. */
export function OverviewPage() {
  return (
    <RequirePermission permission="overview_read">
      <Overview />
    </RequirePermission>
  )
}

function Overview() {
  const overview = useOverview()
  return (
    <div className="flex w-full max-w-[1280px] flex-col">
      <AdminPageHeader
        title="Overview"
        description={overview.data && <span>As of {watDateTime(overview.data.as_of)}</span>}
        actions={
          <Button type="button" variant="light-outline" className="h-10 gap-2 rounded-[12px] px-4" disabled={overview.isFetching} onClick={() => void overview.refetch()}>
            <RefreshCw aria-hidden="true" className={overview.isFetching ? "size-4 animate-spin" : "size-4"} />
            {overview.isFetching ? "Refreshing…" : "Refresh"}
          </Button>
        }
      />
      <QueryBoundary query={overview} what="the overview" lines={6}>
        {() => <OverviewBody data={overview.data!} />}
      </QueryBoundary>
    </div>
  )
}

function OverviewBody({ data }: { data: AdminOverview }) {
  const kyc = Object.entries(data.users.by_kyc_status)
  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Users" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat wide label="Total registered users" value={count(data.users.total)} secondary={`Closed: ${count(data.users.closed)}`} />
        <Stat label="Verified users" value={count(data.users.verified)} to="/admin/users?verification=verified" />
        <Stat label="Unverified users" value={count(data.users.unverified)}>
          {kyc.length > 0 && (
            <details className="text-sm text-[#555653]">
              <summary className="cursor-pointer text-blue-600">By KYC status</summary>
              <ul className="mt-1 flex flex-col gap-0.5">
                {kyc.map(([status, value]) => (
                  <li key={status} className="flex justify-between gap-3">
                    <span>{humanize(status)}</span>
                    <span className="tabular-nums">{count(value)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Stat>
        <Stat
          wide
          label="Total salary paid through PaySplit"
          value={<MoneyText minor={data.salary.confirmed_total_minor} />}
          secondary={`Confirmed customer salary · ${count(data.salary.confirmed_count)} payments`}
        >
          <span className="text-xs text-[#667085]">
            Admin test pay-ins: <MoneyText minor={data.salary.admin_test_payins_total_minor} /> ({count(data.salary.admin_test_payins_count)})
          </span>
        </Stat>
      </section>
      <section aria-label="Pay-ins" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="Eligible for a pay-in" value={count(data.payins.eligible_users)} to="/admin/users?payin_eligible=true" />
        <Stat label="Open pay-in runs" value={count(data.payins.open_runs)} to="/admin/payins?status=awaiting_payment" />
        <Stat wide label="Runs in the last 7 days" value={count(data.payins.runs_last_7_days)} to="/admin/payins" />
      </section>
      <Panel id="recent-runs" title="Recent pay-in runs" className="p-0 sm:p-0 [&>div:first-child]:px-4 [&>div:first-child]:pt-4">
        <RunsTable
          caption="Recent pay-in runs"
          rows={data.recent_payin_runs}
          isPending={false}
          isError={false}
          error={null}
          onRetry={() => undefined}
          empty={<NoRunsYet />}
        />
      </Panel>
    </div>
  )
}
