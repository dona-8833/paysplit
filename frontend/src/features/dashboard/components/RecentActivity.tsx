import { useId, useState } from "react"
import { cn } from "cn"
import { Link } from "react-router"

import { CategoryTag } from "@/components/common/CategoryTag"
import { transactionPath } from "@/features/splits/format"
import { isVoided, SIDE_COLOUR, SIDE_SIGN, sideOf } from "@/features/transactions/amount"
import { TestTag, TransactionStatus } from "@/features/transactions/components/TransactionBits"
import { categoryLabel } from "@/features/transactions/labels"
import type { TransactionListItem } from "@/features/transactions/types"
import { formatNairaWhole } from "@/lib/format"

type Filter = "all" | "wallets" | "beneficiaries"

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All Transactions" },
  { value: "wallets", label: "Wallets" },
  { value: "beneficiaries", label: "Beneficiaries" },
]

const FILTER_TYPES: Record<Exclude<Filter, "all">, readonly string[]> = {
  wallets: ["wallet_allocation", "wallet_to_salary"],
  beneficiaries: ["beneficiary_transfer", "transfer_reversal"],
}

/** "Nov 21, 2025" in the user's time zone. */
function rowDate(value: string, timeZone: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone }).format(date)
}

function rowName(item: TransactionListItem) {
  return item.destination_label ?? item.description
}

/** Credits "+" in green, debits "-" in red; failed and reversed struck through and muted. */
function Amount({ item }: { item: TransactionListItem }) {
  const side = sideOf(item.type, item.direction)
  const voided = isVoided(item.display_status, item.is_uncertain)
  return (
    <span className={cn("whitespace-nowrap tabular-nums", voided ? "text-ink-500 line-through" : SIDE_COLOUR[side])}>
      {SIDE_SIGN[side]}
      {formatNairaWhole(item.amount_minor)}
    </span>
  )
}

type RecentActivityProps = { transactions: TransactionListItem[]; timeZone?: string }

/** "Recent Activity & Splits": the latest money movements, searchable and filtered by destination. */
export function RecentActivity({ transactions, timeZone = "Africa/Lagos" }: RecentActivityProps) {
  const [filter, setFilter] = useState<Filter>("all")
  const [search, setSearch] = useState("")
  const searchId = useId()
  const query = search.trim().toLowerCase()
  const rows = transactions.filter((item) => {
    if (filter !== "all" && !FILTER_TYPES[filter].includes(item.type)) return false
    if (!query) return true
    return [rowName(item), item.description, item.category ?? "", item.reference].some((text) => text.toLowerCase().includes(query))
  })

  return (
    <section aria-labelledby="activity-title" className="flex min-w-0 flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] px-[7px] font-inter">
      <div className="flex min-h-[64px] flex-wrap items-center justify-between gap-3 py-2 pr-[11px] pl-4">
        <h2 id="activity-title" className="text-lg leading-[22px] text-[#171918]">
          Recent Activity &amp; Splits
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={searchId} className="flex h-10 w-[146px] items-center gap-2 rounded-[10px] border border-[#e4e4e4] bg-[#f9f9f9] px-3 focus-within:border-blue-500">
            <img src="/images/dashboard/search-20.svg" alt="" width={20} height={20} className="block size-5 shrink-0" />
            <span className="sr-only">Search activity</span>
            <input
              id={searchId}
              type="search"
              placeholder="Search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full min-w-0 bg-transparent text-base leading-5 text-[#171918] outline-none placeholder:text-[#555653] sm:text-sm"
            />
          </label>
          <div role="radiogroup" aria-label="Show" className="flex items-center rounded-[12px] border border-[#e4e4e4] bg-[#f0f0f0] p-[3px]">
            {FILTERS.map((option) => {
              const selected = option.value === filter
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setFilter(option.value)}
                  className={cn(
                    "h-[34px] rounded-[9px] px-2 text-sm leading-5 whitespace-nowrap text-[#171918] transition-colors focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none",
                    selected ? "bg-[#fff] shadow-[0_1px_2px_rgb(0_0_0/6%)]" : "hover:bg-[rgb(255_255_255/60%)]",
                  )}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="relative overflow-x-auto rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        <table className="w-full min-w-[640px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#e4e4e4] text-xs leading-4 text-[#555653]">
              <th scope="col" className="py-[15px] pr-3 pl-[55px] font-normal">
                Destination / Rule
              </th>
              <th scope="col" className="px-3 font-normal">
                Category
              </th>
              <th scope="col" className="px-3 font-normal">
                Date
              </th>
              <th scope="col" className="px-3 font-normal">
                Status
              </th>
              <th scope="col" className="px-3 font-normal">
                Amount
              </th>
              <th scope="col" className="w-12">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id} className="relative border-b border-[#efefef] text-sm leading-5 text-[#171918] last:border-b-0 hover:bg-[#fafafa]">
                <td className="py-3 pr-3 pl-5">
                  <span className="flex items-center gap-3">
                    <img src="/images/dashboard/money-send.svg" alt="" width={20} height={20} className="block size-5 shrink-0" />
                    <span className="truncate">{rowName(item)}</span>
                    {item.is_test && <TestTag />}
                  </span>
                </td>
                <td className="px-3">{item.category ? <CategoryTag>{categoryLabel(item.category)}</CategoryTag> : "—"}</td>
                <td className="px-3 whitespace-nowrap">{rowDate(item.created_at, timeZone)}</td>
                <td className="px-3">
                  <TransactionStatus item={item} inLink />
                </td>
                <td className="px-3">
                  <Amount item={item} />
                </td>
                <td className="pr-4 text-right">
                  {/* The whole row opens the transaction; the link sits on the chevron for keyboards. */}
                  <Link
                    to={transactionPath(item.id)}
                    aria-label={`View ${rowName(item)}, ${rowDate(item.created_at, timeZone)}`}
                    className="inline-flex rounded-[6px] after:absolute after:inset-0 hover:bg-[#efefef]"
                  >
                    <img src="/images/dashboard/chevron-right.svg" alt="" width={20} height={20} className="block size-5" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="flex h-[139px] flex-col items-center justify-center gap-1 px-4 text-center">
            <span className="text-lg leading-[22px] text-[#000]">{transactions.length ? "No matching activity" : "No activity yet"}</span>
            <span className="text-sm leading-5 text-[#000]">
              {transactions.length ? "Try another search or filter." : "Activities will be displayed here."}
            </span>
          </div>
        )}
      </div>

      <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm leading-5">
        <span className="text-[#555653]">
          {transactions.length > 0 && `Showing ${rows.length} of ${transactions.length} activity entries`}
        </span>
        <Link to="/transactions" className="flex items-center gap-1 text-blue-500 hover:underline">
          View Full Ledger
          <img src="/images/dashboard/chevron-right-blue-16.svg" alt="" width={16} height={16} className="block size-4" />
        </Link>
      </div>
    </section>
  )
}
