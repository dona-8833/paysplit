import { useId, useState, type ComponentProps, type ReactNode } from "react"
import { cn } from "cn"
import { EyeOff } from "lucide-react"

type TextFieldProps = Omit<ComponentProps<"input">, "id"> & {
  label: ReactNode
  id?: string
  /** Adds a show/hide toggle; the input starts masked. */
  revealable?: boolean
  /** Keep the label for screen readers only, when a nearby heading already labels the field visually. */
  hideLabel?: boolean
  error?: string
  containerClassName?: string
  /** A small dropdown inside the box before the input, e.g. a country code or currency. */
  leadingSelect?: { label: string; value: string; options: readonly string[]; onChange: (value: string) => void }
  /** A unit after the input, e.g. "%". Decorative: put the unit in the label too. */
  trailing?: ReactNode
  /** An interactive control inside the box after the input, e.g. a "Change" button. */
  endAction?: ReactNode
}

/** Labelled input from the design system ("Input field" / "Input with label"). */
export function TextField({
  label,
  id,
  revealable = false,
  hideLabel = false,
  type = "text",
  error,
  className,
  containerClassName,
  leadingSelect,
  trailing,
  endAction,
  "aria-describedby": describedBy,
  ...props
}: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`
  const [revealed, setRevealed] = useState(false)
  const inputType = revealable ? (revealed ? "text" : "password") : type

  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-1.5 font-inter", containerClassName)}>
      <label
        htmlFor={inputId}
        className={cn("text-sm leading-5 font-medium text-ink-700 sm:whitespace-nowrap", hideLabel && "sr-only")}
      >
        {label}
      </label>
      <div
        data-slot="text-field-control"
        className={cn(
          "flex h-[60px] w-full items-center gap-2 overflow-clip rounded-[12px] border border-ink-300 bg-[#fff] px-[14px] py-[10px] shadow-ui-xs transition-colors",
          "focus-within:border-blue-500 focus-within:ring-3 focus-within:ring-blue-500/20",
          error && "border-destructive focus-within:border-destructive focus-within:ring-destructive/20",
          leadingSelect && "pl-0",
        )}
      >
        {leadingSelect && (
          <span className="relative -my-[10px] flex h-[calc(100%+20px)] shrink-0 items-center border-r border-ink-300">
            <select
              aria-label={leadingSelect.label}
              value={leadingSelect.value}
              onChange={(event) => leadingSelect.onChange(event.target.value)}
              className="h-full cursor-pointer appearance-none bg-transparent pr-9 pl-[14px] text-base leading-6 text-ink-900 outline-none"
            >
              {leadingSelect.options.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
            <img
              src="/images/settings/chevron-down-sm.svg"
              alt=""
              width={16}
              height={16}
              className="pointer-events-none absolute right-[14px] block size-4"
            />
          </span>
        )}
        <input
          id={inputId}
          type={inputType}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error ? errorId : null, describedBy].filter(Boolean).join(" ") || undefined}
          className={cn(
            "min-w-0 flex-1 bg-transparent text-base leading-6 text-ink-900 outline-none placeholder:text-ink-500",
            className,
          )}
          {...props}
        />
        {trailing && (
          <span aria-hidden="true" className="shrink-0 text-base leading-6 text-ink-600">
            {trailing}
          </span>
        )}
        {endAction && <span className="-mr-[6px] shrink-0">{endAction}</span>}
        {revealable && (
          <button
            type="button"
            onClick={() => setRevealed((value) => !value)}
            aria-label={revealed ? "Hide password" : "Show password"}
            aria-pressed={revealed}
            className="flex size-6 shrink-0 items-center justify-center rounded text-ink-500 focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none"
          >
            {revealed ? (
              <EyeOff className="size-6" strokeWidth={1.5} />
            ) : (
              <img src="/images/auth/eye.svg" alt="" width={24} height={24} className="block size-6" />
            )}
          </button>
        )}
      </div>
      {error && (
        <p id={errorId} className="text-sm leading-5 text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
