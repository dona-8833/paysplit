import type { ReactNode } from "react"
import { cn } from "cn"

import { CopyButton } from "./CopyButton"

type AccountDetailsCardProps = {
  accountNumber: string
  /** Label / value pairs under the number, e.g. Account Name and Bank Name. `copy` adds a copy button. */
  details: { label: string; value: ReactNode; copy?: { value: string; label: string } }[]
  className?: string
  /** Smaller number and the green copy icon, as in the profile menu (Figma). */
  compact?: boolean
}

/** Large account number with a copy button, then the account's details (Figma "Account Details" card). */
export function AccountDetailsCard({ accountNumber, details, className, compact = false }: AccountDetailsCardProps) {
  return (
    <dl
      className={cn(
        "flex flex-col gap-[13px] rounded-[20px] border border-[#e4e4e4] bg-[#fff] px-[15px] pt-[14px] pb-[15px] font-dm-sans",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-sm leading-5 font-light text-[#8d8d8d]">Account Number:</dt>
          <dd
            className={cn(
              "font-medium tracking-[0.3px] break-all text-[#000]",
              compact ? "text-[28px] leading-[34px]" : "text-[40px] leading-[48px]",
            )}
          >
            {accountNumber}
          </dd>
        </div>
        <CopyButton value={accountNumber} label="account number" icon={compact ? undefined : "/images/destinations/copy.svg"} />
      </div>
      {details.map(({ label, value, copy }) => (
        <div key={label} className="flex items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-[3px]">
            <dt className="text-sm leading-5 font-light text-[#8d8d8d]">{label}</dt>
            <dd className="text-base leading-[22px] text-[#000]">{value}</dd>
          </div>
          {copy?.value && <CopyButton value={copy.value} label={copy.label} icon="/images/destinations/copy.svg" />}
        </div>
      ))}
    </dl>
  )
}
