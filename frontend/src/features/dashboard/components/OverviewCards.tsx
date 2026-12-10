import { StatCard } from "@/components/common/StatCard"
import { DashboardSalaryAccount } from "@/features/salary-account/components/DashboardSalaryAccount"
import { useSalarySchedule } from "@/features/salary-account/hooks"
import { formatDate, formatNaira } from "@/lib/format"
import type { DashboardData } from "../data"

/** "₦0.0" is how the design shows an amount that has no data yet. */
function amountOrZero(amount: number | undefined) {
  return amount ? formatNaira(amount) : "₦0.0"
}

type OverviewCardsProps = { data: DashboardData }

export function OverviewCards({ data }: OverviewCardsProps) {
  const { splitAllocation, wallets } = data
  // An estimate from the salary day; a split only runs once the salary is confirmed.
  const nextSplit = useSalarySchedule().data?.next_expected_split_date
  const balance = data.salaryBalance ? formatNaira(data.salaryBalance) : "₦0.00"

  return (
    <section
      aria-label="Account overview"
      className="grid w-full gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,920px)] xl:items-start"
    >
      <DashboardSalaryAccount balance={balance} />

      <div className="grid gap-5 sm:grid-cols-3">
        <StatCard
          title="Split Allocation"
          to="/split-rules"
          value={amountOrZero(splitAllocation?.amount)}
          footer={
            <>
              <span className="truncate">
                {splitAllocation ? `${splitAllocation.runningSplits} Split running` : "No set rule"}
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[#11b01e]">
                <img src="/images/dashboard/arrow-up-green.svg" alt="" width={16} height={16} className="block size-4" />
                {splitAllocation ? `${splitAllocation.shareOfSalary}% of Salary` : "-"}
              </span>
            </>
          }
        />
        <StatCard
          title="Total in Wallets"
          to="/wallet"
          value={amountOrZero(wallets?.total)}
          footer={
            <>
              <span className="truncate">Active wallets</span>
              <span className="shrink-0 text-[#171918]">
                {wallets ? `${wallets.targets} Target wallets` : "No wallet created"}
              </span>
            </>
          }
        />
        <StatCard
          title="Expected Next Split Run"
          to="/split-rules"
          value={nextSplit ? formatDate(nextSplit, { short: true }) : (data.nextSplitRun ?? "-")}
          footer={
            <>
              <span className="truncate">Fund Status:</span>
              {data.fundsAvailable ? (
                <span className="rounded-full bg-[#eef5f0] px-[6px] py-1 text-xs leading-[17px] text-[#589e67]">Available</span>
              ) : (
                <span className="rounded-full bg-[#f7eded] px-[6px] py-1 text-xs leading-[17px] text-[#af4b4b]">Unavailable</span>
              )}
            </>
          }
        />
      </div>
    </section>
  )
}
