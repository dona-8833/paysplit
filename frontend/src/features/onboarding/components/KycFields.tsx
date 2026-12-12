import { useId, type ComponentProps, type FormEvent, type ReactNode } from "react"
import { cn } from "cn"
import { ChevronDown } from "lucide-react"

import { Button } from "@/components/ui/button"
import { fieldBoxClass } from "@/components/ui/select-field"

type StepCardProps = {
  title: string
  description: ReactNode
  submitLabel: string
  submitDisabled?: boolean
  /** Shown above the button, e.g. a form-level error. */
  footer?: ReactNode
  onSubmit: () => void
  children: ReactNode
}

/** White content card of a KYC step: heading, form body, primary action pinned to the bottom. */
export function StepCard({ title, description, submitLabel, submitDisabled, footer, onSubmit, children }: StepCardProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex min-h-[690px] w-full flex-col justify-between gap-10 overflow-clip rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6 md:p-[70px]"
    >
      <div className="flex w-full flex-col gap-[43px]">
        <div className="flex flex-col gap-1">
          <h2 className="text-[28px] font-medium text-[#171918]">{title}</h2>
          <p className="text-lg leading-[25px] text-ink-600">{description}</p>
        </div>
        <div className="flex w-full flex-col gap-6">{children}</div>
      </div>
      <div className="flex w-full flex-col gap-3">
        {footer}
        <Button type="submit" variant="brand" size="xl" disabled={submitDisabled}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="text-sm leading-5 font-medium text-ink-700 sm:whitespace-nowrap">
      {children}
    </label>
  )
}

export type DialOption = { value: string; name: string; dialCode: string }

type PhoneFieldProps = {
  label: string
  /** The selected country's dial code, shown before the number ("+234"). */
  dialCode: string
  error?: string
  /** A line under the field, read with it (e.g. what saving a new number involves). */
  hint?: string
  /**
   * Countries to pick the dial code from (Profile Basics). Without them the dial code is a fixed
   * prefix. The value is the country code, so picking "+44" also picks the United Kingdom.
   */
  dialOptions?: readonly DialOption[]
  dialValue?: string
  onDialChange?: (countryCode: string) => void
  dialDisabled?: boolean
} & Omit<ComponentProps<"input">, "id">

/** Mobile number input with the country's dial code before it, fixed or picked from a list. */
export function PhoneField({
  label,
  dialCode,
  error,
  hint,
  dialOptions,
  dialValue,
  onDialChange,
  dialDisabled,
  ...props
}: PhoneFieldProps) {
  const id = useId()
  const errorId = `${id}-error`
  const prefixId = `${id}-prefix`
  const hintId = `${id}-hint`
  const picker = dialOptions && dialOptions.length > 0 && onDialChange
  return (
    <div className="flex w-full flex-col gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className={cn(fieldBoxClass, "gap-2", error && "border-destructive")}>
        {picker ? (
          <span className="relative flex h-full shrink-0 items-center gap-2 border-r border-ink-300 px-[14px] text-base leading-6 text-ink-900 focus-within:bg-[#f9f9f9]">
            <span id={prefixId} aria-hidden="true">
              {dialCode || "Code"}
            </span>
            <ChevronDown aria-hidden="true" className="size-4 text-ink-700" />
            <select
              aria-label="Country dial code"
              value={dialValue ?? ""}
              disabled={dialDisabled}
              onChange={(event) => onDialChange(event.target.value)}
              className="absolute inset-0 cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
            >
              {!dialValue && (
                <option value="" disabled>
                  Choose a dial code
                </option>
              )}
              {dialOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.name} ({option.dialCode})
                </option>
              ))}
            </select>
          </span>
        ) : (
          dialCode && (
            <span
              id={prefixId}
              className="flex h-full shrink-0 items-center border-r border-ink-300 px-[14px] text-base leading-6 text-ink-500"
            >
              <span className="sr-only">Dial code </span>
              {dialCode}
            </span>
          )
        )}
        <input
          id={id}
          type="tel"
          inputMode="tel"
          aria-invalid={error ? true : undefined}
          aria-describedby={
            [dialCode && !picker ? prefixId : null, error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") ||
            undefined
          }
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent pr-[14px] text-base leading-6 text-ink-900 outline-none placeholder:text-ink-500",
            !dialCode && !picker && "pl-[14px]",
          )}
          {...props}
        />
      </div>
      {error && (
        <p id={errorId} className="text-sm leading-5 text-destructive">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-sm leading-5 text-ink-600">
          {hint}
        </p>
      )}
    </div>
  )
}
