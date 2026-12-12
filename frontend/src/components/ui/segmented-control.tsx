import { useId } from "react"
import { cn } from "cn"

type SegmentedControlProps<T extends string> = {
  label: string
  value: T
  /** `shortLabel` replaces `label` on phones (below 640 px); screen readers always get `label`. */
  options: Array<{ value: T; label: string; shortLabel?: string }>
  onChange: (value: T) => void
  /** Keep the label for screen readers only. */
  hideLabel?: boolean
  /** neutral: grey pill, black text. brand: light-blue pill, blue text (settings tabs). */
  variant?: "neutral" | "brand"
}

/** Pill tabs for picking one option (Figma "Tab / Outline Menu"). */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  hideLabel = false,
  variant = "neutral",
}: SegmentedControlProps<T>) {
  const labelId = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className={hideLabel ? "sr-only" : "text-sm leading-5 font-medium text-ink-700"}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="flex w-fit max-w-full flex-wrap items-center rounded-[14px] bg-[#f9f9f9] p-[3px]"
      >
        {options.map((option) => {
          const selected = option.value === value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={cn(
                "flex items-center justify-center border px-3 py-2 text-sm leading-normal whitespace-nowrap transition-colors focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none",
                selected
                  ? variant === "brand"
                    ? "rounded-[12px] border-[#fff] bg-[#eff5f9] font-medium text-blue-500"
                    : "rounded-[12px] border-[#fff] bg-[rgb(0_0_0/5%)] font-medium text-[#000]"
                  : "rounded-[8px] border-transparent text-[#888] hover:text-[#000]",
              )}
            >
              {option.shortLabel ? (
                <>
                  <span aria-hidden="true" className="sm:hidden">
                    {option.shortLabel}
                  </span>
                  <span className="max-sm:sr-only">{option.label}</span>
                </>
              ) : (
                option.label
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
