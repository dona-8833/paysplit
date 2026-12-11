import type { ReactNode } from "react"
import { cn } from "cn"

import { StatusBadge } from "@/components/common/StatusBadge"
import { statusPresentation } from "@/features/transactions/labels"
import { formatMinorNaira } from "@/lib/format"

import { kycText } from "../format"
import type { KycState } from "../types"

/** Initials on a soft brand circle; there are no profile photos yet. */
export function AdminAvatar({ name, size = 40, className }: { name: string; size?: number; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("")
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)) }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-[#eaf6ff] font-medium text-[#1d5f8b] ring-[3px] ring-[#fff]",
        className,
      )}
    >
      {initials}
    </span>
  )
}

/** Name over email, as in the Figma "Employee" column. */
export function PersonCell({ name, email }: { name: string; email: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-sm leading-5 text-[#171918]">{name}</span>
      <span className="truncate text-xs leading-5 text-[#727272]">{email}</span>
    </span>
  )
}

/** The small "Verified" pill next to a user's name. */
export function KycBadge({ status }: { status: KycState }) {
  const tone = status === "verified" ? "success" : status === "rejected" ? "danger" : status === "pending" ? "pending" : "neutral"
  return <StatusBadge tone={tone} label={kycText(status).label} />
}

const ACCOUNT_STATUS: Record<string, { tone: "success" | "neutral" | "pending" | "danger"; label: string }> = {
  active: { tone: "success", label: "Active" },
  disabled: { tone: "danger", label: "Disabled" },
  closing: { tone: "pending", label: "Closing" },
  closed: { tone: "neutral", label: "Closed" },
}

export function AccountStatusBadge({ status }: { status: string }) {
  const shown = ACCOUNT_STATUS[status] ?? { tone: "neutral" as const, label: status }
  return <StatusBadge tone={shown.tone} label={shown.label} />
}

/** Transfer and payment statuses go through the shared rules: never red or "Failed" while uncertain. */
export function MoneyStatus({ status, uncertain = false }: { status: string; uncertain?: boolean }) {
  const shown = statusPresentation(status, uncertain)
  return <StatusBadge tone={shown.tone} label={shown.label} />
}

/** Signed amount: money in is green, money out to a person red, internal moves blue. */
export function SignedAmount({ minor, direction, kind }: { minor: number; direction: "in" | "out" | "internal"; kind?: string }) {
  const tone =
    direction === "in" ? "text-[#3f7a4c]" : kind === "wallet" || direction === "internal" ? "text-blue-500" : "text-[#d92d20]"
  return (
    <span className={cn("text-sm leading-5 whitespace-nowrap", tone)}>
      {direction === "in" ? "" : "-"}
      {formatMinorNaira(minor)}
    </span>
  )
}

/** Small round icon before a row's destination: wallet (blue), money out (red), money in (green). */
export function DirectionIcon({ direction, kind }: { direction: "in" | "out" | "internal"; kind?: string }) {
  if (direction === "in") {
    return <img src="/images/transactions/money-receive-green.svg" alt="" width={20} height={20} className="block size-5 shrink-0" />
  }
  if (kind === "wallet" || direction === "internal") {
    return (
      <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#eaf6ff]">
        <span className="size-2 rounded-full bg-blue-500" />
      </span>
    )
  }
  return <img src="/images/transactions/money-send-red.svg" alt="" width={20} height={20} className="block size-5 shrink-0" />
}

/** The grey rounded panel the design wraps each page's main content in. */
export function ContentFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("w-full rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 sm:p-[15px]", className)}>{children}</div>
  )
}
