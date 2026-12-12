import { formatMinorNaira, formatNairaWhole } from "@/lib/format"

type MoneyTextProps = {
  /** Amount in kobo, as the API sends money. */
  minor: number
  /** "₦220,000" rather than "₦220,000.00"; kobo still show when there are any. */
  whole?: boolean
  className?: string
}

/** Naira amount from kobo, e.g. 1250050 -> "₦12,500.50". */
export function MoneyText({ minor, whole = false, className }: MoneyTextProps) {
  return <span className={className}>{whole ? formatNairaWhole(minor) : formatMinorNaira(minor)}</span>
}
