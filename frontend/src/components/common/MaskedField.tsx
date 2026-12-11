import { cn } from "cn"
import { maskAccount } from "@/lib/mask"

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
 * A label and a value shown as "••" and its last four characters, whether it arrives full, as
 * "******4821" or as "••4821". The revealed value, when the caller passes one, is shown instead.
 */
export function MaskedField({ label, value, className, revealedValue, onToggleReveal, revealPending }: MaskedFieldProps) {
  const shown = revealedValue ?? maskAccount(value)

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
