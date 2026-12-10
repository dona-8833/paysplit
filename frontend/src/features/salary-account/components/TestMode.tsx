import { cn } from "cn"

/** "Test account" pill shown next to the bank name. Render only when the account's is_test is true. */
export function TestAccountBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-full border border-[#f5c46b] bg-[#fff8eb] px-2 font-inter text-[11px] leading-4 font-medium text-[#8a5a00]",
        className,
      )}
    >
      Test account
    </span>
  )
}

export function TestModeHint({ className }: { className?: string }) {
  return (
    <p className={cn("font-inter text-xs leading-5 text-[#8a5a00]", className)}>
      Test mode: pay in from Paystack&apos;s demo bank
    </p>
  )
}
