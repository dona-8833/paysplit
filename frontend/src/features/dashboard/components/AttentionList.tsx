import { cn } from "cn"
import { AlertTriangle, Info } from "lucide-react"
import { Link } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { UnallocatedPayments } from "@/features/splits/components/UnallocatedPayments"
import { useSplitsOverview } from "@/features/splits/hooks"
import { routeFor } from "@/features/transactions/links"

import type { AttentionItem } from "../types"

/** Codes that need the user to act or wait on something late: warning style. The rest are informational. */
const WARNING_CODES = new Set(["SALARY_AWAITED", "FAILED_TRANSFERS_RECENT", "SALARY_ACCOUNT_NOT_READY"])

const LINK_TEXT: Record<string, string> = {
  SALARY_ACCOUNT_NOT_READY: "Open salary account",
  SALARY_DAY_NOT_SET: "Set salary day",
  NO_ACTIVE_RULES: "Set up rules",
  UNALLOCATED_SALARY: "Split now",
  FAILED_TRANSFERS_RECENT: "View transfers",
  SALARY_AWAITED: "View details",
}

/** One row per thing that needs attention, each linking to where it's resolved. */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  const hasUnallocated = items.some((item) => item.code === "UNALLOCATED_SALARY")
  const overview = useSplitsOverview()
  const unallocated = hasUnallocated ? (overview.data?.unallocated_payments ?? []) : []
  if (items.length === 0) return null
  return (
    <section aria-labelledby="attention-title" className="rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-5 font-inter">
      <h2 id="attention-title" className="text-lg leading-[22px] text-[#171918]">
        Needs your attention
      </h2>
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((item) => {
          const warning = WARNING_CODES.has(item.code)
          const to = routeFor(item.link?.kind, item.link?.id)
          const Icon = warning ? AlertTriangle : Info
          return (
            <li
              key={`${item.code}-${item.link?.id ?? ""}`}
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 rounded-[14px] px-4 py-3 text-sm leading-5",
                warning ? "bg-[#fff6e5] text-[#5c3d0c]" : "bg-[#f4f7fa] text-[#171918]",
              )}
            >
              <span className="flex items-start gap-2">
                <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", warning ? "text-[#8a5a12]" : "text-[#1d5f8b]")} />
                <span>
                  {warning && <span className="sr-only">Warning: </span>}
                  {item.message}
                  {item.amount_minor !== null && item.amount_minor !== undefined && item.amount_minor > 0 && (
                    <>
                      {" "}
                      (<MoneyText minor={item.amount_minor} />)
                    </>
                  )}
                  {item.code === "UNALLOCATED_SALARY" && <UnallocatedPayments payments={unallocated} className="mt-2 flex flex-col gap-2" />}
                </span>
              </span>
              {to && (
                <Link to={to} className="font-medium text-blue-500 hover:underline">
                  {LINK_TEXT[item.code] ?? "View"}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
