import { cn } from "cn"

import { HintTooltip } from "@/components/common/HintTooltip"
import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"

import { isVoided, SIDE_COLOUR, SIDE_SIGN, sideOf } from "../amount"
import { statusPresentation, UNCERTAIN_HINT } from "../labels"
import type { Direction, DisplayStatus } from "../types"

type AmountProps = {
  minor: number
  type: string
  direction: Direction
  status: DisplayStatus
  isUncertain?: boolean
  className?: string
}

/**
 * A transaction amount: credits "+₦…" in green, debits "-₦…" in red (see `sideOf`). Failed and
 * reversed amounts are struck through and muted.
 */
export function TransactionAmount({ minor, type, direction, status, isUncertain, className }: AmountProps) {
  const side = sideOf(type, direction)
  const voided = isVoided(status, isUncertain)
  return (
    <span className={cn("whitespace-nowrap tabular-nums", voided ? "text-ink-500 line-through" : SIDE_COLOUR[side], className)}>
      {SIDE_SIGN[side]}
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
