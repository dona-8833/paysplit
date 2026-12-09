import { useId, useState } from "react"
import { cn } from "cn"
import { Link } from "react-router"

import { CategoryTag } from "@/components/common/CategoryTag"
import { StatusBadge } from "@/components/common/StatusBadge"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import { formatNaira } from "@/lib/format"
import type { Activity, ActivityKind } from "../data"

type Filter = "all" | ActivityKind

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All Transactions" },
  { value: "wallet", label: "Wallets" },
  { value: "beneficiary", label: "Beneficiaries" },
]

const COLUMNS = "grid grid-cols-[42px_281px_145px_122px_123px_minmax(110px,1fr)_20px] items-center pr-[13px] pl-[14px]"

function signedAmount(amount: number) {
  return `${amount < 0 ? "-" : "+"}${formatNaira(Math.abs(amount))}`
}

type RecentActivityProps = {
  activities: Activity[]
  total: number
}

export function RecentActivity({ activities, total }: RecentActivityProps) {
  const searchId = useId()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [checked, setChecked] = useState<Set<string>>(new Set())

  const needle = query.trim().toLowerCase()
  const rows = activities.filter(
    (activity) =>
      (filter === "all" || activity.kind === filter) &&
      (!needle || `${activity.destination} ${activity.category}`.toLowerCase().includes(needle)),
  )
  const allChecked = rows.length > 0 && rows.every((row) => checked.has(row.id))

  function toggle(id: string) {
    setChecked((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setChecked(allChecked ? new Set() : new Set(rows.map((row) => row.id)))
  }

  return (
    <section
      aria-labelledby="activity-title"
      className="flex min-w-0 flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] px-[7px]"
    >
      <div className="flex min-h-[58px] flex-wrap items-center justify-between gap-3 py-2 pr-[18px] pl-4">
        <h2 id="activity-title" className="text-lg leading-[22px] text-[#171918]">
          Recent Activity &amp; Splits
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={searchId} className="sr-only">
            Search activity
          </label>
          <div className="flex h-10 w-[146px] items-center gap-2 rounded-[12px] border border-[#e4e4e4] px-[13px] focus-within:border-blue-500">
            <img src="/images/dashboard/search-20.svg" alt="" width={20} height={20} className="block size-5" />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              className="w-full min-w-0 bg-transparent text-sm leading-5 text-[#171918] outline-none placeholder:text-[#555653]"
            />
          </div>
          <div
            role="group"
            aria-label="Filter activity"
            className="flex h-10 items-center rounded-[12px] border border-[#e4e4e4] bg-[rgb(228_228_228/27%)] p-px"
          >
            {FILTERS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={cn(
                  "h-9 rounded-[10px] px-[9px] text-sm leading-5 text-[#171918] transition-colors",
                  filter === value ? "bg-[#fff] shadow-[0_1px_2px_rgb(0_0_0/4%)]" : "hover:bg-[rgb(255_255_255/60%)]",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        <div role="table" aria-labelledby="activity-title" className="overflow-x-auto">
          <div className="min-w-[860px]">
            <div role="row" className={cn(COLUMNS, "h-[45px] text-xs leading-[15px] text-[#555653]")}>
              <span role="columnheader">
                <TableCheckbox
                  aria-label="Select all activity"
                  checked={allChecked}
                  disabled={rows.length === 0}
                  onChange={toggleAll}
                />
              </span>
              <span role="columnheader">Destination / Rule</span>
              <span role="columnheader">Category</span>
              <span role="columnheader">Date</span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Amount</span>
              <span role="columnheader" className="sr-only">
                Details
              </span>
            </div>

            {rows.map((activity) => (
              <div
                role="row"
                key={activity.id}
                className={cn(COLUMNS, "h-[50px] border-t border-[#e4e4e4] text-sm leading-5 text-[#171918]")}
              >
                <span role="cell">
                  <TableCheckbox
                    aria-label={`Select ${activity.destination} on ${activity.date}`}
                    checked={checked.has(activity.id)}
                    onChange={() => toggle(activity.id)}
                  />
                </span>
                <span role="cell" className="flex min-w-0 items-center gap-[14px]">
                  <img src="/images/dashboard/money-send.svg" alt="" width={20} height={20} className="block size-5" />
                  <span className="truncate">{activity.destination}</span>
                </span>
                <span role="cell">
                  <CategoryTag>{activity.category}</CategoryTag>
                </span>
                <span role="cell">{activity.date}</span>
                <span role="cell">
                  <StatusBadge status={activity.status} />
                </span>
                <span role="cell" className="text-blue-500">
                  {signedAmount(activity.amount)}
                </span>
                <span role="cell">
                  <Link
                    to="/transactions"
                    aria-label={`View ${activity.destination} on ${activity.date}`}
                    className="block rounded-[6px] hover:bg-[#f2f2f2]"
                  >
                    <img src="/images/dashboard/chevron-right.svg" alt="" width={20} height={20} className="block size-5" />
                  </Link>
                </span>
              </div>
            ))}
          </div>
        </div>
        {rows.length === 0 && (
          <div className="flex h-[139px] flex-col items-center justify-center gap-1 border-t border-[#e4e4e4] px-4 text-center">
            <span className="text-lg leading-[22px] text-[#000]">
              {activities.length === 0 ? "No activity yet" : "No matching activity"}
            </span>
            <span className="text-sm leading-5 text-[#000]">
              {activities.length === 0 ? "Activities will be displayed here." : "Try another search or filter."}
            </span>
          </div>
        )}
      </div>

      <div className="flex h-[49px] items-center justify-between gap-3 px-[10px]">
        <p className="text-sm leading-5 text-[#555653]">
          {total > 0 && `Showing ${rows.length} of ${total} activity entries`}
        </p>
        {total > 0 && (
          <Link to="/transactions" className="flex items-center gap-1 text-sm leading-5 text-blue-500 hover:underline">
            View Full Ledger
            <img src="/images/dashboard/chevron-right-blue-16.svg" alt="" width={16} height={16} className="block size-4" />
          </Link>
        )}
      </div>
    </section>
  )
}
