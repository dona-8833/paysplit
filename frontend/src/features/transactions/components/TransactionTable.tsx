import { useEffect, useRef } from "react"
import { cn } from "cn"

import { CategoryTag } from "@/components/common/CategoryTag"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import { formatNairaWhole } from "@/lib/format"

import { categoryLabel } from "../labels"
import { destinationText, rowDateTime } from "../rows"
import type { TransactionListItem } from "../types"
import { TestTag, TransactionStatus } from "./TransactionBits"

type Tone = "in" | "out" | "wallet"

const ICONS: Record<Tone, string> = {
  in: "/images/transactions/money-receive-green.svg",
  out: "/images/transactions/money-send-red.svg",
  wallet: "/images/dashboard/money-send.svg",
}

const AMOUNT_COLOURS: Record<Tone, string> = {
  in: "text-[#0f9d3a]",
  out: "text-[#e5484d]",
  wallet: "text-blue-500",
}

const WALLET_TYPES = new Set(["wallet_allocation", "wallet_to_salary"])

function toneOf(item: TransactionListItem): Tone {
  if (item.direction === "in") return "in"
  if (item.direction === "out" && !WALLET_TYPES.has(item.type)) return "out"
  return "wallet"
}

/**
 * Money in is green, transfers out red and wallet moves blue. Failed and reversed amounts are
 * struck through and muted, and money in only turns green once it has actually arrived.
 */
export function RowAmount({ item, className }: { item: TransactionListItem; className?: string }) {
  const tone = toneOf(item)
  const voided = !item.is_uncertain && (item.display_status === "failed" || item.display_status === "reversed")
  const settled = !item.is_uncertain && item.display_status === "successful"
  const sign = tone === "in" || (item.direction === "internal" && item.type !== "wallet_allocation") ? "" : "-"
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums",
        voided ? "text-ink-500 line-through" : tone === "in" && !settled ? "text-[#171918]" : AMOUNT_COLOURS[tone],
        className,
      )}
    >
      {sign}
      {formatNairaWhole(item.amount_minor)}
    </span>
  )
}

function RowIcon({ item }: { item: TransactionListItem }) {
  return <img src={ICONS[toneOf(item)]} alt="" width={20} height={20} className="block size-5 shrink-0" />
}

type TransactionTableProps = {
  items: TransactionListItem[]
  /** Id of the heading that names the table. */
  labelledBy: string
  timeZone?: string
  /** Ids of the selected transactions, on this page or any other. */
  selected: { has: (id: string) => boolean }
  /** Selects or deselects these rows. */
  onToggle: (items: TransactionListItem[], selected: boolean) => void
  onOpen: (item: TransactionListItem) => void
}

/**
 * Transaction & Splits History (Figma "Transactions"). From md up: a table whose rows open the
 * Transaction Details drawer; below md: a list of tappable rows doing the same.
 */
export function TransactionTable({ items, labelledBy, timeZone = "Africa/Lagos", selected, onToggle, onOpen }: TransactionTableProps) {
  const allRef = useRef<HTMLInputElement>(null)
  const checkedOnPage = items.filter((item) => selected.has(item.id)).length
  const allChecked = items.length > 0 && checkedOnPage === items.length

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = checkedOnPage > 0 && !allChecked
  }, [checkedOnPage, allChecked])

  return (
    <>
      <div className="relative hidden overflow-x-auto md:block">
        <table aria-labelledby={labelledBy} className="w-full min-w-[1040px] border-collapse text-left font-inter">
          <thead>
            <tr className="h-[45px] text-xs leading-[15px] text-[#555653]">
              <th scope="col" className="w-[55px] pl-5">
                <TableCheckbox ref={allRef} aria-label="Select all on this page" checked={allChecked} onChange={(event) => onToggle(items, event.target.checked)} />
              </th>
              <th scope="col" className="w-[281px] font-normal">
                Reference
              </th>
              <th scope="col" className="w-[281px] font-normal">
                Destination
              </th>
              <th scope="col" className="w-[203px] font-normal">
                Category
              </th>
              <th scope="col" className="w-[211px] font-normal">
                Date
              </th>
              <th scope="col" className="w-[123px] font-normal">
                Status
              </th>
              <th scope="col" className="font-normal">
                Amount
              </th>
              <th scope="col" className="w-[52px]">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const name = destinationText(item)
              return (
                <tr key={item.id} className="relative h-[50px] cursor-pointer border-t border-[#e4e4e4] text-sm leading-5 text-[#171918] hover:bg-[#fafafa]">
                  <td className="relative z-10 pl-5">
                    <TableCheckbox
                      aria-label={`Select ${item.reference}`}
                      checked={selected.has(item.id)}
                      onChange={(event) => onToggle([item], event.target.checked)}
                    />
                  </td>
                  <td className="pr-4 whitespace-nowrap">{item.reference}</td>
                  <td className="max-w-[300px] pr-4">
                    <span className="flex items-center gap-[14px]">
                      <RowIcon item={item} />
                      <span className="truncate">{name}</span>
                      {item.is_test && <TestTag />}
                    </span>
                  </td>
                  <td className="pr-4">
                    {item.category ? <CategoryTag>{categoryLabel(item.category)}</CategoryTag> : <span className="text-[#555653]">—</span>}
                  </td>
                  <td className="pr-4 whitespace-nowrap">{rowDateTime(item.created_at, timeZone)}</td>
                  <td className="pr-4">
                    <TransactionStatus item={item} inLink />
                  </td>
                  <td className="pr-4">
                    <RowAmount item={item} />
                  </td>
                  <td className="pr-4 text-right">
                    {/* The whole row opens the details; the button sits on the chevron for keyboards. */}
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      aria-label={`View details of ${name}, ${item.reference}`}
                      className="inline-flex rounded-[6px] after:absolute after:inset-0 hover:bg-[#efefef] focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none"
                    >
                      <img src="/images/dashboard/chevron-right.svg" alt="" width={20} height={20} className="block size-5" />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <ul aria-labelledby={labelledBy} className="divide-y divide-[#e4e4e4] md:hidden">
        {items.map((item) => {
          const name = destinationText(item)
          return (
            <li key={item.id} className="flex items-start">
              {/* A finger-sized tap area around the 13px box. */}
              <label className="flex shrink-0 cursor-pointer items-start self-stretch pt-[16px] pr-1 pb-3 pl-4">
                <TableCheckbox
                  aria-label={`Select ${item.reference}`}
                  checked={selected.has(item.id)}
                  onChange={(event) => onToggle([item], event.target.checked)}
                />
              </label>
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="flex min-w-0 flex-1 items-start gap-3 py-3 pr-4 pl-2 text-left font-inter hover:bg-[#fafafa]"
              >
                <RowIcon item={item} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm leading-5 font-medium text-[#171918]">{name}</span>
                    {item.is_test && <TestTag className="shrink-0" />}
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm leading-5">
                    <RowAmount item={item} />
                    <TransactionStatus item={item} inLink />
                  </span>
                  <span className="flex min-w-0 flex-wrap gap-x-2 text-xs leading-4 text-[#555653]">
                    <span className="whitespace-nowrap">{rowDateTime(item.created_at, timeZone)}</span>
                    <span className="min-w-0 truncate">{item.reference}</span>
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
