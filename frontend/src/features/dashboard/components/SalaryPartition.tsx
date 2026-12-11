import { Link } from "react-router"

import { EmptyState } from "@/components/common/EmptyState"
import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { executionPath, executionPresentation } from "@/features/splits/format"
import type { ExecutionSummary } from "@/features/splits/types"
import { formatDate } from "@/lib/format"

/** Wallets and beneficiaries are validated hues; pending is a grey hatch (not a success colour), remaining is the track. */
const SEGMENTS = [
  { key: "allocated_wallets_minor", label: "To wallets", color: "#2b9be6" },
  { key: "transferred_beneficiaries_minor", label: "To beneficiaries", color: "#d0622a" },
  { key: "pending_minor", label: "Pending", color: "#8a8d91", texture: true },
  { key: "remaining_minor", label: "Remaining", color: "#e4e4e4" },
] as const

const PENDING_TEXTURE = "repeating-linear-gradient(45deg, #8a8d91 0 3px, #d9dadc 3px 6px)"

type SalaryPartitionProps = { execution: ExecutionSummary | null; timeZone?: string }

/** The last split as one stacked bar: wallets, beneficiaries, pending and what stayed in the account. */
export function SalaryPartition({ execution, timeZone }: SalaryPartitionProps) {
  return (
    <section aria-labelledby="partition-title" className="flex flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-[7px] pt-0 font-inter">
      <div className="flex h-[57px] items-center justify-between px-5">
        <h2 id="partition-title" className="text-lg leading-[22px] text-[#171918]">
          Last split
        </h2>
        <Link to="/splits" className="flex items-center gap-[6px] text-base leading-5 text-blue-500 hover:underline">
          All splits
          <img src="/images/dashboard/chevron-right-blue.svg" alt="" width={20} height={20} className="block size-5" />
        </Link>
      </div>
      <div className="flex flex-col gap-4 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-5">
        {execution ? (
          <>
            <p className="flex flex-wrap items-center gap-2 text-sm text-[#555653]">
              {formatDate(execution.executed_at, { timeZone })} · <MoneyText minor={execution.available_minor} className="text-[#171918]" /> split
              <StatusBadge tone={executionPresentation(execution.status).tone} label={executionPresentation(execution.status).label} />
            </p>
            <div aria-hidden="true" className="flex h-4 w-full gap-[2px] overflow-hidden rounded-[4px] bg-[#f4f4f4]">
              {SEGMENTS.map((segment) => {
                const value = execution[segment.key]
                if (value <= 0) return null
                return (
                  <span
                    key={segment.key}
                    className="h-full first:rounded-l-[4px] last:rounded-r-[4px]"
                    // flex-grow takes the kobo amounts as weights: no float maths on the money itself.
                    style={{ flexGrow: value, flexBasis: 0, background: "texture" in segment ? PENDING_TEXTURE : segment.color }}
                  />
                )
              })}
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {SEGMENTS.map((segment) => (
                <div key={segment.key} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-1 size-3 shrink-0 rounded-[3px]"
                    style={{ background: "texture" in segment ? PENDING_TEXTURE : segment.color }}
                  />
                  <span className="flex flex-col">
                    <dt className="text-xs text-[#555653]">{segment.label}</dt>
                    <dd className="font-medium text-[#171918]">
                      <MoneyText minor={execution[segment.key]} />
                    </dd>
                  </span>
                </div>
              ))}
            </dl>
            <Link to={executionPath(execution.id)} className="self-start text-sm text-blue-500 hover:underline">
              View split {execution.reference}
            </Link>
          </>
        ) : (
          <EmptyState message="No splits yet" description="When your salary is split, you'll see where it went here.">
            <Link to="/split-rules" className="mt-1 text-sm text-blue-500 hover:underline">
              See your rules
            </Link>
          </EmptyState>
        )}
      </div>
    </section>
  )
}
