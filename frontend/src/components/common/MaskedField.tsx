import { cn } from "cn"

type MaskedFieldProps = {
  label: string
  value: string
  className?: string
  /**
   * The full value, only while the caller has revealed it (e.g. from an audited endpoint). The
   * caller owns it and must drop it again; this component never stores it.
   */
  revealedValue?: string | null
  /** Shows a Reveal/Hide button when given. */
  onToggleReveal?: () => void
  revealPending?: boolean
}

/**
 * A label and a value with all but the last four characters hidden. Values that arrive already
 * masked (e.g. "*******4821") stay as they are, unless the caller passes the revealed value.
 */
export function MaskedField({ label, value, className, revealedValue, onToggleReveal, revealPending }: MaskedFieldProps) {
  const maskedValue = value.length > 4 ? `${"*".repeat(value.length - 4)}${value.slice(-4)}` : value
  const shown = revealedValue ?? maskedValue

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-2", className)}>
      <span>
        {label}: <span className="tabular-nums" aria-live="polite">{shown}</span>
      </span>
      {onToggleReveal && (
        <button
          type="button"
          onClick={onToggleReveal}
          disabled={revealPending}
          aria-label={revealedValue ? `Hide ${label.toLowerCase()}` : `Reveal ${label.toLowerCase()}`}
          className="text-sm font-medium text-blue-500 underline disabled:opacity-60"
        >
          {revealPending ? "Revealing…" : revealedValue ? "Hide" : "Reveal"}
        </button>
      )}
    </span>
  )
}
