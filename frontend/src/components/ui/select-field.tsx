import { useId, type ComponentProps, type ReactNode } from "react"
import { cn } from "cn"

export const fieldBoxClass =
  "flex h-[60px] w-full items-center overflow-clip rounded-[12px] border border-ink-300 bg-[#fff] shadow-ui-xs transition-colors focus-within:border-blue-500 focus-within:ring-3 focus-within:ring-blue-500/20"

export type SelectOption = string | { value: string; label: string }

type SelectFieldProps = Omit<ComponentProps<"select">, "id"> & {
  label: string
  options: readonly SelectOption[]
  /** Shown greyed out while no value is chosen. */
  placeholder?: string
  /** Decoration before the value, e.g. a colour swatch. */
  leading?: ReactNode
  error?: string
}

/** Native select styled as the design's dropdown input (label, 60px box, chevron). */
export function SelectField({ label, options, placeholder, leading, error, className, value, "aria-describedby": describedBy, ...props }: SelectFieldProps) {
  const id = useId()
  const empty = value === "" || value === undefined
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm leading-5 font-medium text-ink-700 sm:whitespace-nowrap">
        {label}
      </label>
      <div className={cn(fieldBoxClass, "relative gap-2 pl-[14px]", error && "border-destructive")}>
        {leading}
        <select
          id={id}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={[describedBy, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined}
          className={cn(
            "h-full min-w-0 flex-1 cursor-pointer appearance-none bg-transparent pr-12 text-base leading-6 outline-none",
            empty && placeholder ? "text-ink-500" : "text-[#000]",
            className,
          )}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((option) => {
            const { value: optionValue, label: optionLabel } =
              typeof option === "string" ? { value: option, label: option } : option
            return (
              <option key={optionValue} value={optionValue}>
                {optionLabel}
              </option>
            )
          })}
        </select>
        <img
          src="/images/app/arrow-down.svg"
          alt=""
          width={24}
          height={24}
          className="pointer-events-none absolute right-[14px] block size-6"
        />
      </div>
      {error && (
        <p id={`${id}-error`} className="text-sm leading-5 text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
