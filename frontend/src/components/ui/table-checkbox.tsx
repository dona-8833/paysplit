import type { InputHTMLAttributes } from "react"
import { cn } from "cn"

type TableCheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">

/** 13px row-selection checkbox: light outline, brand fill when checked (Figma table "Checkbox"). */
export function TableCheckbox({ className, ...props }: TableCheckboxProps) {
  return (
    <input
      type="checkbox"
      className={cn(
        "block size-[13px] cursor-pointer appearance-none rounded-[2.5px] border border-[#e4e4e4] bg-[#fff] bg-center bg-no-repeat transition-colors",
        "checked:border-blue-500 checked:bg-blue-500 checked:bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 13 13'%3E%3Cpath d='M3.5 6.8l2 2 4-4.3' fill='none' stroke='white' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")]",
        "focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none disabled:cursor-not-allowed",
        className,
      )}
      {...props}
    />
  )
}
