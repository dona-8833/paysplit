import type { ReactNode } from "react"
import { cn } from "cn"

export type TransactionStatus = "Success" | "Failed" | "Pending"

/** Colour families. Labels, not colour, carry the meaning: every badge says what it is in words. */
export type BadgeTone = "success" | "danger" | "pending" | "attention" | "info" | "neutral"

const TONE_STYLES: Record<BadgeTone, string> = {
  success: "bg-[#eef5f0] text-[#3f7a4c]",
  danger: "bg-[#f7eded] text-[#a03d3d]",
  pending: "bg-[#fff6e5] text-[#8a5a12]",
  attention: "bg-[#fdeee4] text-[#9a4512]",
  info: "bg-[#eaf3fc] text-[#1d5f8b]",
  neutral: "bg-[#f0f1f3] text-ink-700",
}

const TRANSACTION_TONES: Record<TransactionStatus, BadgeTone> = {
  Success: "success",
  Failed: "danger",
  Pending: "pending",
}

type StatusBadgeProps =
  | { status: TransactionStatus; className?: string }
  | { tone: BadgeTone; label: string; icon?: ReactNode; className?: string }

/** Pill showing a status (Figma "Success" / "Failed" tags), for transactions or any labelled tone. */
export function StatusBadge(props: StatusBadgeProps) {
  const { tone, label, icon } =
    "status" in props
      ? { tone: TRANSACTION_TONES[props.status], label: props.status, icon: undefined }
      : props
  return (
    <span
      className={cn(
        "inline-flex h-[25px] items-center gap-1 rounded-full px-[6px] text-xs leading-[15px] whitespace-nowrap",
        TONE_STYLES[tone],
        props.className,
      )}
    >
      {icon}
      {label}
    </span>
  )
}
