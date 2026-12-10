import { cn } from "cn"

type MaskedFieldProps = {
  label: string
  value: string
  className?: string
}

/**
 * A label and a value with all but the last four characters hidden. There is deliberately no way
 * to reveal the rest: values that arrive already masked (e.g. "*******4821") stay as they are.
 */
export function MaskedField({ label, value, className }: MaskedFieldProps) {
  const maskedValue = value.length > 4 ? `${"*".repeat(value.length - 4)}${value.slice(-4)}` : value

  return (
    <span className={cn(className)}>
      {label}: <span className="tabular-nums">{maskedValue}</span>
    </span>
  )
}
