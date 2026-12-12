import { useState } from "react"
import { cn } from "cn"
import { useNavigate } from "react-router"

import { StatusBadge } from "@/components/common/StatusBadge"
import { RuleFormModal } from "@/features/split-rules/components/RuleFormModal"
import { notRunningText, ruleBadge, ruleValueText } from "@/features/split-rules/format"
import { useSplitRule } from "@/features/split-rules/hooks"
import { formatModifiedDate } from "../format"
import type { LinkedRule } from "../types"

type LinkedRuleCardProps = {
  destination: { type: "wallet" | "beneficiary"; id: string }
  rule: LinkedRule | null
  /** Wide: details left, action right (wallets). Stacked: one column (beneficiary sidebar). */
  layout?: "wide" | "stacked"
}

function RuleButton({ onClick, label, className }: { onClick: () => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-[37px] items-center justify-center gap-2 rounded-[12px] border border-blue-500 px-4 text-sm leading-5 text-blue-500 transition-colors hover:bg-[#eaf6ff]",
        className,
      )}
    >
      <img src="/images/destinations/refresh-blue.svg" alt="" width={16} height={16} className="block size-4" />
      {label}
    </button>
  )
}

/** The split rule that feeds this destination: "Create split rule", or its summary with "Reconfigure rule". */
export function LinkedRuleCard({ destination, rule, layout = "wide" }: LinkedRuleCardProps) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ruleQuery = useSplitRule(rule?.id)
  const detail = ruleQuery.data
  const buttonClass = layout === "stacked" ? "w-full" : undefined

  const modal = (
    <RuleFormModal
      open={open}
      ruleId={rule?.id}
      preselect={rule ? undefined : destination}
      onClose={() => setOpen(false)}
      onReconfigure={(id) => navigate(`/split-rules?edit=${encodeURIComponent(id)}`)}
    />
  )

  if (!rule) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-4">
        <p className="text-sm leading-5 text-[#555653]">No split rule sends money here yet.</p>
        <RuleButton onClick={() => setOpen(true)} label="Create split rule" className={buttonClass} />
        {modal}
      </div>
    )
  }

  const badge = detail ? ruleBadge(detail) : null
  const notRunning = detail && detail.status === "active" ? notRunningText(detail) : null
  const stacked = layout === "stacked"
  const modified = detail?.updated_at ? (
    <p className="text-sm leading-5 text-[#727272]">Last Modified: {formatModifiedDate(detail.updated_at)}</p>
  ) : null

  return (
    <div
      className={cn(
        "flex gap-4 rounded-[20px] border border-[#e4e4e4] bg-[#fff]",
        stacked ? "flex-col px-4 pt-[17px] pb-4" : "flex-wrap items-center justify-between py-[18px] pr-[15px] pl-4",
      )}
    >
      <div className="flex min-w-0 flex-col gap-[7px]">
        <p className="text-sm leading-5 text-[#171918]">{stacked ? "Allocation Method & Value" : "Allocation Method/Value"}</p>
        {detail ? (
          <p className="text-lg leading-6 font-semibold text-[#171918]">{ruleValueText(detail)}</p>
        ) : (
          <p className="text-sm leading-5 text-[#727a90]">{ruleQuery.isError ? "Rule details couldn't load." : "Loading rule…"}</p>
        )}
        {(badge && badge.label !== "Active") || notRunning ? (
          <span className="flex flex-wrap gap-2">
            {badge && badge.label !== "Active" && <StatusBadge tone={badge.tone} label={badge.label} />}
            {notRunning && <StatusBadge tone="pending" label={notRunning} className="max-w-full truncate" />}
          </span>
        ) : null}
      </div>
      {stacked ? (
        <>
          <RuleButton onClick={() => setOpen(true)} label="Reconfigure Rule" className={buttonClass} />
          {modified}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {modified}
          <RuleButton onClick={() => setOpen(true)} label="Reconfigure Rule" />
        </div>
      )}
      {modal}
    </div>
  )
}
