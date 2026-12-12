import { useRef, type ClipboardEvent, type KeyboardEvent, type Ref } from "react"
import { cn } from "cn"

type OtpInputProps = {
  value: string[]
  onChange: (value: string[]) => void
  label?: string
  /** Marks every box invalid (red border, aria-invalid). */
  invalid?: boolean
  /** Id of the message describing the error or hint, announced with each box. */
  describedBy?: string
  disabled?: boolean
  autoFocus?: boolean
  /** Ref to the group, e.g. to move focus back to the first box. */
  ref?: Ref<HTMLDivElement>
}

/** Segmented one-digit-per-box verification code field. */
export function OtpInput({
  value,
  onChange,
  label = "Verification code",
  invalid = false,
  describedBy,
  disabled = false,
  autoFocus = false,
  ref,
}: OtpInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([])

  function setDigit(index: number, digit: string) {
    const next = [...value]
    next[index] = digit
    onChange(next)
  }

  function focus(index: number) {
    refs.current[Math.max(0, Math.min(value.length - 1, index))]?.focus()
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !value[index]) {
      event.preventDefault()
      setDigit(index - 1, "")
      focus(index - 1)
    } else if (event.key === "ArrowLeft") {
      focus(index - 1)
    } else if (event.key === "ArrowRight") {
      focus(index + 1)
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, value.length)
    if (!digits) return
    event.preventDefault()
    onChange(value.map((current, index) => digits[index] ?? current))
    focus(digits.length)
  }

  return (
    <div ref={ref} role="group" aria-label={label} className="flex w-full items-start gap-1.5 px-0 min-[360px]:gap-2 sm:gap-[10px] sm:px-[42px]">
      {value.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            refs.current[index] = element
          }}
          value={digit}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={1}
          aria-label={`Digit ${index + 1} of ${value.length}`}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          autoFocus={autoFocus && index === 0}
          onChange={(event) => {
            const nextDigit = event.target.value.replace(/\D/g, "").slice(-1)
            setDigit(index, nextDigit)
            if (nextDigit) focus(index + 1)
          }}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          onFocus={(event) => event.target.select()}
          className={cn(
            // No padding: the digit is centred, and padding would stop the boxes shrinking on small phones.
            "h-12 w-full min-w-0 flex-1 rounded-[10px] border border-[#dde3e8] bg-[#fff] p-0 text-center font-dm-sans text-xl leading-6 font-medium text-[#102d40] outline-none transition-colors sm:h-[60px] sm:text-2xl",
            "focus:border-blue-500 disabled:opacity-60",
            invalid && "border-destructive focus:border-destructive",
          )}
        />
      ))}
    </div>
  )
}
