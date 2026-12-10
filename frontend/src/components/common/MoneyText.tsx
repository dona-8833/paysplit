import { formatMinorNaira } from "@/lib/format"

type MoneyTextProps = {
  /** Amount in kobo, as the API sends money. */
  minor: number
  className?: string
}

/** Naira amount from kobo, e.g. 1250050 -> "₦12,500.50". */
export function MoneyText({ minor, className }: MoneyTextProps) {
  return <span className={className}>{formatMinorNaira(minor)}</span>
}
