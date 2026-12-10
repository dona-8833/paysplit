import type { ComponentProps } from "react"

import { TextField } from "@/components/ui/text-field"

type AmountInputProps = Omit<ComponentProps<typeof TextField>, "value" | "onChange" | "type" | "inputMode"> & {
  /** The text as typed ("1,500.50"); convert with parseNairaToKobo. */
  value: string
  onChange: (value: string) => void
}

/** Naira amount: digits, commas and up to 2 decimals. Other characters are dropped as you type. */
export function AmountInput({ value, onChange, placeholder = "e.g. 25,000", ...props }: AmountInputProps) {
  return (
    <TextField
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      value={value}
      onChange={(event) => {
        const next = event.target.value.replace(/[^\d,.]/g, "")
        // Keep only the first decimal point.
        const [head, ...rest] = next.split(".")
        onChange(rest.length ? `${head}.${rest.join("")}` : head)
      }}
    />
  )
}
