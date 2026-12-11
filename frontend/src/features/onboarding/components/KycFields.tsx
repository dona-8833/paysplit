import { useId, type ComponentProps, type FormEvent, type ReactNode } from "react"
import { cn } from "cn"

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
    <label htmlFor={htmlFor} className="text-sm leading-5 font-medium whitespace-nowrap text-ink-700">
      {children}
    </label>
  )
}

type PhoneFieldProps = {
  label: string
  /** The selected country's dial code, shown before the number ("+234"). */
  dialCode: string
  error?: string
  /** A line under the field, read with it (e.g. what saving a new number involves). */
  hint?: string
} & Omit<ComponentProps<"input">, "id">

/** Mobile number input with the country's dial code as a fixed prefix (the country picks it). */
export function PhoneField({ label, dialCode, error, hint, ...props }: PhoneFieldProps) {
  const id = useId()
  const errorId = `${id}-error`
  const prefixId = `${id}-prefix`
  const hintId = `${id}-hint`
  return (
    <div className="flex w-full flex-col gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className={cn(fieldBoxClass, "gap-2", error && "border-destructive")}>
        {dialCode && (
          <span
            id={prefixId}
            className="flex h-full shrink-0 items-center border-r border-ink-300 px-[14px] text-base leading-6 text-ink-500"
          >
            <span className="sr-only">Dial code </span>
            {dialCode}
          </span>
        )}
        <input
          id={id}
          type="tel"
          inputMode="tel"
          aria-invalid={error ? true : undefined}
          aria-describedby={[dialCode ? prefixId : null, error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent pr-[14px] text-base leading-6 text-ink-900 outline-none placeholder:text-ink-500",
            !dialCode && "pl-[14px]",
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
