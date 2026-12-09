import { cn } from "cn"

export type TransactionStatus = "Success" | "Failed" | "Pending"

const STATUS_STYLES: Record<TransactionStatus, string> = {
  Success: "bg-[#eef5f0] text-[#589e67]",
  Failed: "bg-[#f7eded] text-[#af4b4b]",
  Pending: "bg-[#fff6e5] text-[#b7791f]",
}

type StatusBadgeProps = {
  status: TransactionStatus
  className?: string
}

/** Pill showing a transaction's outcome (Figma "Success" / "Failed" tags). */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex h-[25px] items-center rounded-full px-[6px] text-xs leading-[15px]",
        STATUS_STYLES[status],
        className,
      )}
    >
      {status}
    </span>
  )
}
