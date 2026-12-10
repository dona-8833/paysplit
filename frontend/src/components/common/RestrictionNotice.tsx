import { cn } from "cn"
import { Lock } from "lucide-react"
import { Link } from "react-router"

import { useTimeZone } from "@/features/onboarding/hooks"
import { formatDate } from "@/lib/format"
import type { NextStep, Restriction } from "@/lib/restrictions"

import { MoneyText } from "./MoneyText"

type NextStepTextProps = {
  next: NextStep
  /** Starts the "confirm it's you" check, when the page has one. */
  onConfirmIdentity?: () => void
  /** Called when the unlock link is followed, e.g. to close a menu. */
  onNavigate?: () => void
}

/** The next step of a restriction: unlock link, reset date, available amount or "Confirm it's you". */
export function NextStepText({ next, onConfirmIdentity, onNavigate }: NextStepTextProps) {
  const timeZone = useTimeZone()
  switch (next.kind) {
    case "unlock":
      return (
        <Link to={next.to} onClick={onNavigate} className="font-medium text-blue-500 underline">
          {next.label}
        </Link>
      )
    case "limit_resets":
      return <span>Limit resets on {formatDate(next.resetsAt, { timeZone })}.</span>
    case "available":
      return (
        <span>
          Available: <MoneyText minor={next.availableMinor} className="font-medium text-ink-900" />
        </span>
      )
    case "confirm_identity":
      return onConfirmIdentity ? (
        <button type="button" onClick={onConfirmIdentity} className="font-medium text-blue-500 underline">
          Confirm it&apos;s you
        </button>
      ) : (
        <span className="font-medium">Confirm it&apos;s you</span>
      )
  }
}

type RestrictionNoticeProps = {
  restriction: Restriction
  /** "alert" for a refused request the user just made; "note" for a standing explanation. */
  role?: "alert" | "note"
  id?: string
  className?: string
  onConfirmIdentity?: () => void
}

/** FR-06: why something can't happen, in one line, with what to do next. */
export function RestrictionNotice({ restriction, role = "note", id, className, onConfirmIdentity }: RestrictionNoticeProps) {
  return (
    <p
      role={role === "alert" ? "alert" : undefined}
      className={cn("flex flex-wrap items-center gap-x-2 font-inter text-sm leading-5 text-ink-600", className)}
    >
      <Lock aria-hidden="true" className="size-3.5 shrink-0" />
      <span id={id}>{restriction.message}</span>
      {restriction.next && <NextStepText next={restriction.next} onConfirmIdentity={onConfirmIdentity} />}
    </p>
  )
}
