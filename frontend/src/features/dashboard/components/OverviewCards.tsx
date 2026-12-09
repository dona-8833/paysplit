import { useState } from "react"
import { Link } from "react-router"

import { LockedAction } from "@/components/common/LockedAction"
import { StatCard } from "@/components/common/StatCard"
import { formatNaira } from "@/lib/format"
import type { DashboardData } from "../data"

/** "₦0.0" is how the design shows an amount that has no data yet. */
function amountOrZero(amount: number | undefined) {
  return amount ? formatNaira(amount) : "₦0.0"
}

type OverviewCardsProps = { data: DashboardData }

export function OverviewCards({ data }: OverviewCardsProps) {
  const [showBalance, setShowBalance] = useState(true)
  const { splitAllocation, wallets } = data
  const balance = data.salaryBalance ? formatNaira(data.salaryBalance) : "₦0.00"

  return (
    <section
      aria-label="Account overview"
      className="grid w-full gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,920px)] xl:items-start"
    >
      <div className="flex flex-col xl:pt-[39px]">
        <h2 className="text-base leading-5 text-[#171918]">Salary Account Balance</h2>
        <div className="mt-[21px] flex items-center gap-4">
          <p className="text-[44px] leading-[54px] font-bold text-[#171918]">
            {showBalance ? balance : "₦*****"}
          </p>
          <button
            type="button"
            onClick={() => setShowBalance((value) => !value)}
            aria-label={showBalance ? "Hide balance" : "Show balance"}
            aria-pressed={!showBalance}
            className="flex size-10 items-center justify-center rounded-full transition-colors hover:bg-[#eef2f6]"
          >
            <img src="/images/auth/eye.svg" alt="" width={24} height={24} className="block size-9" />
          </button>
        </div>
        <p className="mt-[10px] flex flex-wrap items-center gap-x-[13px] text-sm leading-5 text-[#555653]">
          <span>No account number yet</span>
          <LockedAction action="view_salary_account" display="compact">
            <Link to="/salary-account" className="text-blue-500 hover:underline">
              View Account Details
            </Link>
          </LockedAction>
        </p>
      </div>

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
          value={data.nextSplitRun ?? "-"}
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
