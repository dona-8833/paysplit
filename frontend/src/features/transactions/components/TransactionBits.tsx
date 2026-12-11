import { cn } from "cn"

import { HintTooltip } from "@/components/common/HintTooltip"
import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"

import { statusPresentation, UNCERTAIN_HINT } from "../labels"
import type { Direction, DisplayStatus } from "../types"

type AmountProps = {
  minor: number
  direction: Direction
  status: DisplayStatus
  isUncertain?: boolean
  className?: string
}

/** Whether an amount didn't (or may not) go through: never styled as money received. */
function isUnsettled(status: DisplayStatus, isUncertain?: boolean) {
  return isUncertain || status !== "successful"
}

/**
 * A transaction amount styled by direction: "+₦…" for money in (green only once successful),
 * "−₦…" for money out, no sign for moves between the user's own accounts. Failed and reversed
 * amounts are struck through and muted.
 */
export function TransactionAmount({ minor, direction, status, isUncertain, className }: AmountProps) {
  const voided = !isUncertain && (status === "failed" || status === "reversed")
  const sign = direction === "in" ? "+" : direction === "out" ? "−" : ""
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums",
        direction === "in" && !isUnsettled(status, isUncertain) ? "text-[#0f7a2a]" : "text-[#171918]",
        voided && "text-ink-500 line-through",
        className,
      )}
    >
      {sign}
      <MoneyText minor={minor} />
    </span>
  )
}

type StatusProps = {
  item: { display_status: DisplayStatus; is_uncertain: boolean }
  /** Inside a link the hint can't be its own focus stop: it's read as text instead. */
  inLink?: boolean
}

/** Status pill for a transaction; waiting rows explain that the bank hasn't answered yet. */
export function TransactionStatus({ item, inLink = false }: StatusProps) {
  const badge = statusPresentation(item.display_status, item.is_uncertain)
  const pill = <StatusBadge tone={badge.tone} label={badge.label} />
  if (!badge.waitingOnBank) return pill
  if (inLink) {
    return (
      <span title={UNCERTAIN_HINT} className="inline-flex">
        {pill}
        <span className="sr-only">. {UNCERTAIN_HINT}</span>
      </span>
    )
  }
  return <HintTooltip hint={UNCERTAIN_HINT}>{pill}</HintTooltip>
}

/** Marks a provider test-mode transaction: no real money moved. */
export function TestTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-full border border-[#f5c46b] bg-[#fff8eb] px-2 font-inter text-[11px] leading-4 font-medium text-[#8a5a00]",
        className,
      )}
    >
      Test
    </span>
  )
}

/** Small "Archived" / "Rule deleted" marker. */
export function MutedTag({ children }: { children: string }) {
  return (
    <span className="inline-flex h-5 items-center rounded-full bg-[#f0f1f3] px-2 font-inter text-[11px] leading-4 font-medium text-ink-700">
      {children}
    </span>
  )
}
