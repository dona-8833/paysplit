import { cn } from "cn"
import { Link } from "react-router"

import { StatusBadge } from "@/components/common/StatusBadge"
import { formatRuleValue, ruleLink } from "../format"
import type { LinkedRule } from "../types"

type LinkedRuleCardProps = {
  destination: { type: "wallet" | "beneficiary"; id: string }
  rule: LinkedRule | null
  /** Wide: details left, action right (wallets). Stacked: one column (beneficiary sidebar). */
  layout?: "wide" | "stacked"
}

function RuleLink({ to, label, className }: { to: string; label: string; className?: string }) {
  return (
    <Link
      to={to}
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

/** The split rule that feeds this destination: "Create split rule", or its summary with "Reconfigure rule". */
export function LinkedRuleCard({ destination, rule, layout = "wide" }: LinkedRuleCardProps) {
  const to = ruleLink(destination.type, destination.id, rule)

  if (!rule) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-4">
        <p className="text-sm leading-5 text-[#555653]">No split rule sends money here yet.</p>
        <RuleLink to={to} label="Create split rule" className={layout === "stacked" ? "w-full" : undefined} />
      </div>
    )
  }

  const summary = (
    <div className="flex flex-col gap-[7px]">
      <p className="flex flex-wrap items-center gap-2 text-sm leading-5 text-[#555653]">
        {rule.name}
        <StatusBadge tone={rule.status === "active" ? "success" : "neutral"} label={rule.status === "active" ? "Active" : "Paused"} />
      </p>
      <p className="text-base leading-5 font-semibold text-[#171918]">
        {formatRuleValue(rule)} <span className="text-sm font-normal text-[#727a90]">· priority {rule.priority}</span>
      </p>
    </div>
  )

  return (
    <div
      className={cn(
        "flex gap-4 rounded-[20px] border border-[#e4e4e4] bg-[#fff]",
        layout === "stacked" ? "flex-col px-4 pt-[17px] pb-4" : "flex-wrap items-center justify-between pt-[22px] pr-[15px] pb-[15px] pl-4",
      )}
    >
      {summary}
      <RuleLink to={to} label="Reconfigure rule" className={layout === "stacked" ? "w-full" : undefined} />
    </div>
  )
}
