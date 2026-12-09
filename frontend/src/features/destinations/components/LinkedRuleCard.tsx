import { cn } from "cn"
import { Link } from "react-router"

import type { LinkedRule } from "../data"
import { formatModifiedDate, formatRuleValue } from "../format"

type LinkedRuleCardProps = {
  rule: LinkedRule | null
  /** Wide: details left, action right (wallets). Stacked: one column (beneficiary sidebar). */
  layout?: "wide" | "stacked"
}

function ReconfigureLink({ label, className }: { label: string; className?: string }) {
  return (
    <Link
      to="/split-rules"
      className={cn(
        "flex h-[37px] items-center justify-center gap-2 rounded-[12px] border border-blue-500 px-4 text-sm leading-5 text-blue-500 transition-colors hover:bg-[#eaf6ff]",
        className,
      )}
    >
      <img src="/images/destinations/refresh-blue.svg" alt="" width={16} height={16} className="block size-4" />
      {label}
    </Link>
  )
}

/** The split rule that feeds this destination, with a link to change it. */
export function LinkedRuleCard({ rule, layout = "wide" }: LinkedRuleCardProps) {
  const methodLabel = layout === "wide" ? "Allocation Method/Value" : "Allocation Method & Value"

  if (!rule) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-4">
        <p className="text-sm leading-5 text-[#555653]">No split rule sends money here yet.</p>
        <ReconfigureLink label="Create Rule" className={layout === "stacked" ? "w-full" : undefined} />
      </div>
    )
  }

  const modified = <p className="text-sm leading-5 text-[#727a90]">Last Modified: {formatModifiedDate(rule.lastModified)}</p>
  const value = (
    <div className="flex flex-col gap-[7px]">
      <p className="text-sm leading-5 text-[#555653]">{methodLabel}</p>
      <p className="text-base leading-5 font-semibold text-[#171918]">{formatRuleValue(rule)}</p>
    </div>
  )

  if (layout === "stacked") {
    return (
      <div className="flex flex-col gap-[14px] rounded-[20px] border border-[#e4e4e4] bg-[#fff] px-4 pt-[17px] pb-4">
        {value}
        <ReconfigureLink label="Reconfigure Rule" className="-mt-0.5 w-full" />
        {modified}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#e4e4e4] bg-[#fff] pt-[22px] pr-[15px] pb-[15px] pl-4">
      {value}
      <div className="flex flex-wrap items-center gap-4">
        {modified}
        <ReconfigureLink label="Reconfigure Rule" />
      </div>
    </div>
  )
}
