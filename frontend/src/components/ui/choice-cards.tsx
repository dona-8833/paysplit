import type { ReactNode } from "react"
import { cn } from "cn"

export type ChoiceOption<T extends string> = { value: T; title: string; detail: string; icon?: ReactNode }

type ChoiceCardsProps<T extends string> = {
  name: string
  /** Accessible group name; shown visually only when `showLabel` is set. */
  label: string
  showLabel?: boolean
  value: T
  options: ChoiceOption<T>[]
  onChange: (value: T) => void
}

/** Side-by-side selectable cards with a radio indicator (Figma "Recipients" / "Avatar and file upload"). */
export function ChoiceCards<T extends string>({ name, label, showLabel, value, options, onChange }: ChoiceCardsProps<T>) {
  return (
    <fieldset className="flex w-full min-w-0 flex-col gap-1.5">
      <legend className={cn(showLabel ? "mb-1.5 text-sm leading-5 font-medium text-ink-700" : "sr-only")}>{label}</legend>
      <div className="flex w-full flex-col gap-[10px] sm:flex-row">
        {options.map((option) => {
          const selected = option.value === value
          return (
            <label
              key={option.value}
              className={cn(
                "flex min-w-0 flex-1 cursor-pointer items-start gap-5 rounded-[14px] border p-3 font-dm-sans text-sm transition-colors has-focus-visible:ring-3 has-focus-visible:ring-blue-500/30",
                selected ? "border-[#000]" : "border-[#eaeaea] hover:border-ink-300",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span className="flex min-w-0 flex-1 items-start gap-2">
                {option.icon && (
                  <span className="flex size-[42px] shrink-0 items-center justify-center rounded-[12px] bg-[#f3f3f3]">
                    {option.icon}
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      "leading-[1.55] font-medium break-words",
                      selected ? "text-[#000]" : "text-[#131316]",
                    )}
                  >
                    {option.title}
                  </span>
                  <span className="leading-[1.4] break-words text-[#888]">{option.detail}</span>
                </span>
              </span>
              {selected ? (
                <img src="/images/kyc/radio-selected.svg" alt="" width={24} height={24} className="block size-6 shrink-0" />
              ) : (
                <span className="size-6 shrink-0 rounded-full border-[1.5px] border-[#e5e7ea]" aria-hidden="true" />
              )}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
