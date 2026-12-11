import { useId, useState } from "react"

import { OtpInput } from "@/components/ui/otp-input"
import { TextField } from "@/components/ui/text-field"

import { emptyCode, type CodeValue } from "../lib/code"

type CodeFieldProps = {
  value: CodeValue
  onChange: (value: CodeValue) => void
  error?: string
  /** Offer "Use a recovery code instead". */
  allowRecovery?: boolean
  autoFocus?: boolean
  disabled?: boolean
}

/**
 * Authenticator code (6 boxes, paste fills them all) or, when allowed, a recovery code (xxxx-xxxx).
 * The value lives in the caller's state only.
 */
export function CodeField({ value, onChange, error, allowRecovery = false, autoFocus = false, disabled }: CodeFieldProps) {
  const errorId = useId()
  const [focusNext, setFocusNext] = useState(autoFocus)
  return (
    <div className="flex flex-col gap-2">
      {value.kind === "totp" ? (
        <>
          <span className="text-sm leading-5 font-medium text-ink-700">Authenticator code</span>
          <OtpInput
            label="Authenticator code"
            value={value.digits}
            onChange={(digits) => onChange({ kind: "totp", digits })}
            invalid={Boolean(error)}
            describedBy={error ? errorId : undefined}
            autoFocus={focusNext}
            disabled={disabled}
          />
        </>
      ) : (
        <TextField
          label="Recovery code"
          placeholder="xxxx-xxxx"
          autoComplete="off"
          spellCheck={false}
          autoFocus={focusNext}
          disabled={disabled}
          value={value.text}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange({ kind: "recovery", text: event.target.value.slice(0, 9) })}
        />
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm leading-5 text-destructive">
          {error}
        </p>
      )}
      {allowRecovery && (
        <button
          type="button"
          className="self-start text-sm font-medium text-blue-500 hover:underline"
          onClick={() => {
            setFocusNext(true)
            onChange(value.kind === "totp" ? { kind: "recovery", text: "" } : emptyCode())
          }}
        >
          {value.kind === "totp" ? "Use a recovery code instead" : "Use your authenticator app instead"}
        </button>
      )}
    </div>
  )
}
