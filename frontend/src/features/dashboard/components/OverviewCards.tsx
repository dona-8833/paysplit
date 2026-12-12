import type { ReactNode } from "react"
import { cn } from "cn"
import { Link } from "react-router"

import { SALARY_SCHEDULE_PATH } from "@/features/settings/sections"
import { formatNairaWhole } from "@/lib/format"

import type { DashboardSummary } from "../types"

type CardProps = {
  title: string
  to: string
  value: ReactNode
  /** The two notes under the figure: left and right. */
  notes: [ReactNode, ReactNode]
}

/** Light-blue overview card (Figma): title with a chevron, the figure, two notes below. */
function OverviewCard({ title, to, value, notes }: CardProps) {
  return (
    <Link
      to={to}
      className="group flex min-h-[160px] min-w-0 flex-col rounded-[20px] bg-[linear-gradient(180deg,#eaf6ff_0%,rgb(234_246_255/0%)_100%)] px-5 pt-5 pb-4 font-inter transition-shadow hover:shadow-[0_4px_16px_rgb(51_167_245/12%)]"
    >
      <span className="flex items-center justify-between gap-2">
        <h3 className="truncate text-base leading-5 text-[#171918]">{title}</h3>
        <img
          src="/images/dashboard/chevron-right.svg"
          alt=""
          width={20}
          height={20}
          className="block size-5 transition-transform group-hover:translate-x-0.5"
        />
      </span>
      <span className="mt-[42px] truncate text-[32px] leading-[39px] font-semibold text-[#171918]">{value}</span>
      <span className="mt-[11px] flex items-center justify-between gap-2 text-sm leading-5 text-[#555653]">
        {notes[0]}
        {notes[1]}
      </span>
    </Link>
  )
}

/** "Fund Status": whether salary is in the account waiting to be split. */
function FundStatus({ available }: { available: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs leading-4",
        available ? "bg-[#e8f7ec] text-[#0f7a2a]" : "bg-[#ffe9e9] text-[#c4322f]",
      )}
    >
      {available ? "Available" : "Unavailable"}
    </span>
  )
}

/** "Nov 25, 2026" from "2026-11-25". */
function shortDate(value: string) {
  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date)
}

type OverviewCardsProps = {
  summary: DashboardSummary
  /** Active split rules, once loaded. */
  activeRules: number | undefined
}

/** Split Allocation, Total in Wallets and Expected Next Split Run (Figma). */
export function OverviewCards({ summary, activeRules }: OverviewCardsProps) {
  const { period_totals: totals, balances, schedule, wallets } = summary
  const salary = totals.salary_received_minor
  // Whole percent of the salary that was split; none when no salary arrived.
  const share = salary > 0 ? Math.round((totals.total_allocated_minor / salary) * 100) : null
  const targets = wallets.filter((wallet) => wallet.target_amount_minor !== null).length
  const nextSplit = schedule.next_expected_split_date

  return (
    <section aria-label="Account overview" className="grid min-w-0 gap-5 sm:grid-cols-3">
      <OverviewCard
        title="Split Allocation"
        to="/splits"
        value={formatNairaWhole(totals.total_allocated_minor)}
        notes={[
          <span key="rules">
            {activeRules === undefined ? "" : activeRules === 0 ? "No set rule" : `${activeRules} Split running`}
          </span>,
          <span key="share" className="flex items-center gap-1 text-[#0f9d2d]">
            <img src="/images/dashboard/arrow-up-green.svg" alt="" width={16} height={16} className="block size-4" />
            {share === null ? "-" : `${share}% of Salary`}
          </span>,
        ]}
      />
      <OverviewCard
        title="Total in Wallets"
        to="/wallet"
        value={formatNairaWhole(balances.wallets_total_minor)}
        notes={[
          <span key="active">Active wallets</span>,
          <span key="targets" className="text-[#171918]">
            {wallets.length === 0 ? "No wallet created" : `${targets} Target ${targets === 1 ? "wallet" : "wallets"}`}
          </span>,
        ]}
      />
      <OverviewCard
        title="Expected Next Split Run"
        to={SALARY_SCHEDULE_PATH}
        value={nextSplit ? shortDate(nextSplit) : "-"}
        notes={[<span key="label">Fund Status:</span>, <FundStatus key="status" available={balances.unallocated_salary_minor > 0} />]}
      />
    </section>
  )
}
