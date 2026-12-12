import { Link, useNavigate } from "react-router"

import { CategoryTag } from "@/components/common/CategoryTag"
import { CopyButton } from "@/components/common/CopyButton"
import { transactionPath } from "@/features/splits/format"
import { formatDateTime } from "@/lib/format"

import { categoryLabel, typeLabel } from "../labels"
import type { TransactionListItem } from "../types"
import { TestTag, TransactionAmount, TransactionStatus } from "./TransactionBits"

type TransactionTableProps = {
  items: TransactionListItem[]
  /** Id of the heading that names the table. */
  labelledBy: string
  timeZone?: string
}

function Amount({ item }: { item: TransactionListItem }) {
  return (
    <TransactionAmount
      minor={item.amount_minor}
      direction={item.direction}
      status={item.display_status}
      isUncertain={item.is_uncertain}
    />
  )
}

/**
 * Transaction history. From md up: a table with every column; below md: a list of tappable
 * rows (description, date, amount, status) that open the detail.
 */
export function TransactionTable({ items, labelledBy, timeZone = "Africa/Lagos" }: TransactionTableProps) {
  const navigate = useNavigate()

  return (
    <>
      <div className="hidden relative overflow-x-auto md:block">
        <table aria-labelledby={labelledBy} className="w-full min-w-[1100px] border-collapse text-left font-inter">
          <thead>
            <tr className="h-[45px] text-xs leading-[15px] text-[#555653]">
              <th scope="col" className="pl-4 font-normal">
                Date and time (WAT)
              </th>
              <th scope="col" className="font-normal">
                Reference
              </th>
              <th scope="col" className="font-normal">
                Description
              </th>
              <th scope="col" className="font-normal">
                Type
              </th>
              <th scope="col" className="font-normal">
                Category or destination
              </th>
              <th scope="col" className="font-normal">
                From
              </th>
              <th scope="col" className="font-normal">
                To
              </th>
              <th scope="col" className="text-right font-normal">
                Amount
              </th>
              <th scope="col" className="pr-4 pl-4 font-normal">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                onClick={(event) => {
                  // Clicks on the row's own controls (links, copy) do their own thing.
                  if ((event.target as HTMLElement).closest("a, button")) return
                  navigate(transactionPath(item.id))
                }}
                className="h-[54px] cursor-pointer border-t border-[#e4e4e4] text-sm leading-5 text-[#171918] hover:bg-[#fafafa]"
              >
                <td className="pl-4 whitespace-nowrap">{formatDateTime(item.created_at, { timeZone })}</td>
                <td>
                  <span className="flex items-center gap-1">
                    <span className="font-mono text-xs">{item.reference}</span>
                    <CopyButton value={item.reference} label={`reference ${item.reference}`} icon="/images/destinations/copy.svg" className="scale-75" />
                  </span>
                </td>
                <td className="max-w-[240px]">
                  <span className="flex items-center gap-2">
                    <Link to={transactionPath(item.id)} className="truncate hover:underline">
                      {item.description}
                    </Link>
                    {item.is_test && <TestTag />}
                  </span>
                </td>
                <td className="whitespace-nowrap">{typeLabel(item.type, item.type_label)}</td>
                <td>
                  {item.category ? (
                    <CategoryTag>{categoryLabel(item.category)}</CategoryTag>
                  ) : (
                    <span className="text-[#555653]">{item.destination_label ?? "—"}</span>
                  )}
                </td>
                <td className="max-w-[160px] truncate">{item.source_label ?? "—"}</td>
                <td className="max-w-[160px] truncate">{item.destination_label ?? "—"}</td>
                <td className="text-right">
                  <Amount item={item} />
                </td>
                <td className="pr-4 pl-4">
                  <TransactionStatus item={item} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul aria-labelledby={labelledBy} className="divide-y divide-[#e4e4e4] md:hidden">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={transactionPath(item.id)} className="flex items-start justify-between gap-3 px-4 py-3 font-inter hover:bg-[#fafafa]">
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm leading-5 font-medium text-[#171918]">{item.description}</span>
                  {item.is_test && <TestTag />}
                </span>
                <span className="text-xs leading-4 text-[#555653]">{formatDateTime(item.created_at, { timeZone })}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 text-sm">
                <Amount item={item} />
                <TransactionStatus item={item} inLink />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
