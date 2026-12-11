import type { ReactNode } from "react"
import { cn } from "cn"
import { Link } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"

import { PERIOD_NAMES } from "../hooks"
import type { DashboardSummary } from "../types"

type CardProps = {
  title: string
  /** When the figure is from: the period ("This month · 1–31 Dec 2026") or "Right now". */
  when: string
  to?: string
  value: ReactNode
  children?: ReactNode
}

/** Light-blue overview card (Figma "Overview"): title, when the figure is from, the figure, notes. */
function OverviewCard({ title, when, to, value, children }: CardProps) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <h3 className="truncate text-base leading-5 text-[#171918]">{title}</h3>
        {to && <img src="/images/dashboard/chevron-right.svg" alt="" width={20} height={20} className="block size-5 transition-transform group-hover:translate-x-0.5" />}
      </div>
      <p className="mt-1 text-xs leading-4 text-[#555653]">{when}</p>
      <p className="mt-5 truncate text-[28px] leading-[34px] font-semibold text-[#171918]">{value}</p>
      {children && <div className="mt-2 flex flex-col gap-1 text-sm leading-[18px] text-[#555653]">{children}</div>}
    </>
  )
  const className =
    "group flex min-h-[168px] min-w-0 flex-col rounded-[20px] bg-[linear-gradient(180deg,#eaf6ff_0%,rgb(234_246_255/0%)_100%)] px-5 pt-5 pb-4 font-inter"
  return to ? (
    <Link to={to} className={cn(className, "transition-shadow hover:shadow-[0_4px_16px_rgb(51_167_245/12%)]")}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

type OverviewCardsProps = { summary: DashboardSummary }

/**
 * Period totals and current balances. Each period figure names its period; success-only figures
 * never include pending or in-confirmation money, which get their own muted lines.
 */
export function OverviewCards({ summary }: OverviewCardsProps) {
  const { period, period_totals: totals, balances, salary_in_confirmation: confirming } = summary
  const when = `${PERIOD_NAMES[period.key] ?? "Period"} · ${period.label}`

  return (
    <section aria-label="Account overview" className="grid gap-5 sm:grid-cols-2 2xl:grid-cols-4">
      <OverviewCard
        title="Salary received"
        when={when}
        to="/transactions?type=salary_credit"
        value={<MoneyText minor={totals.salary_received_minor} />}
      >
        <span>
          {totals.salary_received_count} {totals.salary_received_count === 1 ? "payment" : "payments"}
        </span>
        {confirming.count > 0 && (
          <span>
            <MoneyText minor={confirming.amount_minor} /> being confirmed
          </span>
        )}
        {totals.moved_back_from_wallets_minor > 0 && (
          <span>
            Moved back from wallets: <MoneyText minor={totals.moved_back_from_wallets_minor} />
          </span>
        )}
        {totals.returned_to_salary_minor > 0 && (
          <span>
            Returned transfers: <MoneyText minor={totals.returned_to_salary_minor} />
          </span>
        )}
      </OverviewCard>

      <OverviewCard title="Total allocated" when={`${when} · successful only`} to="/splits" value={<MoneyText minor={totals.total_allocated_minor} />}>
        <span>
          Wallets <MoneyText minor={totals.allocated_to_wallets_minor} /> · Beneficiaries{" "}
          <MoneyText minor={totals.transferred_to_beneficiaries_minor} />
        </span>
        {totals.fees_charged_minor > 0 && (
          <span>
            Fees: <MoneyText minor={totals.fees_charged_minor} />
          </span>
        )}
      </OverviewCard>

      <OverviewCard title="Total in Wallets" when="Right now" to="/wallet" value={<MoneyText minor={balances.wallets_total_minor} />}>
        <span>
          {summary.wallets.length} {summary.wallets.length === 1 ? "wallet" : "wallets"}
        </span>
      </OverviewCard>

      <OverviewCard
        title="Remaining in salary account"
        when="Right now"
        value={balances.salary_account_minor === null ? "—" : <MoneyText minor={balances.salary_account_minor} />}
      >
        {balances.salary_account_minor === null && <span>Available once your salary account is active</span>}
        {balances.pending_outgoing_minor > 0 && (
          <span className="text-ink-500">
            <MoneyText minor={balances.pending_outgoing_minor} /> on its way to beneficiaries
          </span>
        )}
      </OverviewCard>
    </section>
  )
}
