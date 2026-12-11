import { useId, useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { OtpInput } from "@/components/ui/otp-input"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { describeError, INVALID_CODE_MESSAGE } from "@/features/auth/errors"
import { RESEND_COOLDOWN_SECONDS } from "@/features/auth/pages/useVerifyEmailFlow"
import { OTP_LENGTH } from "@/features/auth/schemas"
import { isStepUpCancelled } from "@/features/auth/step-up/step-up"
import { useCountdown } from "@/hooks/useCountdown"
import { isApiError } from "@/lib/api-client"
import { toast } from "@/lib/toast"

import { EMAIL_CHANGE_IMPACT } from "../copy"
import { useConfirmEmailChange, useStartEmailChange } from "../hooks"
import { newEmailSchema } from "../schemas"

const emptyCode = () => Array<string>(OTP_LENGTH).fill("")

function formatSeconds(total: number) {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

type ChangeEmailDialogProps = {
  currentEmail: string
  /** Opens at the code step for a change already requested (the masked new address). */
  pendingEmailMasked?: string | null
  onClose: () => void
}

/** New email -> "Confirm it's you" -> 6-digit code sent to the new address (FR-25). */
export function ChangeEmailDialog({ currentEmail, pendingEmailMasked, onClose }: ChangeEmailDialogProps) {
  const [sentTo, setSentTo] = useState<string | null>(pendingEmailMasked ?? null)
  const [email, setEmail] = useState("")

  return sentTo ? (
    <CodeStep sentTo={sentTo} newEmail={email || null} onRestart={() => setSentTo(null)} onClose={onClose} />
  ) : (
    <EmailStep
      currentEmail={currentEmail}
      email={email}
      onEmailChange={setEmail}
      onSent={(masked) => setSentTo(masked)}
      onClose={onClose}
    />
  )
}

type EmailStepProps = {
  currentEmail: string
  email: string
  onEmailChange: (email: string) => void
  onSent: (maskedEmail: string) => void
  onClose: () => void
}

function EmailStep({ currentEmail, email, onEmailChange, onSent, onClose }: EmailStepProps) {
  const start = useStartEmailChange()
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = newEmailSchema(currentEmail).safeParse({ new_email: email })
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message)
      return
    }
    setFormError(null)
    try {
      const started = await start.mutateAsync(parsed.data.new_email)
      onSent(started.new_email_masked)
    } catch (error) {
      if (isStepUpCancelled(error)) return
      if (isApiError(error) && (error.code === "EMAIL_TAKEN" || error.fields?.new_email)) {
        setFieldError(error.fields?.new_email ?? error.message)
        return
      }
      setFormError(describeError(error))
    }
  }

  return (
    <Modal width={540} onClose={onClose}>
      <ModalHeader title="Change your email" description={EMAIL_CHANGE_IMPACT} />
      <form noValidate onSubmit={(event) => void handleSubmit(event)} aria-busy={start.isPending} className="flex w-full flex-col">
        <div className="flex flex-col gap-4 px-6">
          <TextField
            label="New email address"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            error={fieldError}
            onChange={(event) => {
              onEmailChange(event.target.value)
              setFieldError(undefined)
            }}
          />
          <p className="font-inter text-sm leading-5 text-ink-600">We&apos;ll ask for your password before sending the code.</p>
          <FormAlert message={formError} />
        </div>
        <ModalActions className="flex-col sm:flex-row">
          <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={start.isPending}>
            {start.isPending ? "Sending…" : "Send code"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}

type CodeStepProps = {
  sentTo: string
  /** The address typed in this dialog, for "resend"; null when reopening an earlier request. */
  newEmail: string | null
  onRestart: () => void
  onClose: () => void
}

function CodeStep({ sentTo, newEmail, onRestart, onClose }: CodeStepProps) {
  const confirm = useConfirmEmailChange()
  const resend = useStartEmailChange()
  const countdown = useCountdown(RESEND_COOLDOWN_SECONDS)
  const otpRef = useRef<HTMLDivElement>(null)
  const messageId = useId()
  const [code, setCode] = useState<string[]>(emptyCode)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function focusFirstDigit() {
    requestAnimationFrame(() => otpRef.current?.querySelector("input")?.focus())
  }

  function submit(digits: string[]) {
    if (confirm.isPending || digits.some((digit) => !digit)) return
    setError(null)
    setNotice(null)
    confirm.mutate(digits.join(""), {
      onSuccess: () => {
        toast({ message: "Email address updated. You've been signed out on your other devices." })
        onClose()
      },
      onError: (failure) => {
        if (isApiError(failure) && failure.code === "INVALID_OR_EXPIRED_CODE") {
          setCode(emptyCode())
          setError(INVALID_CODE_MESSAGE)
          focusFirstDigit()
        } else {
          setError(describeError(failure))
        }
      },
    })
  }

  function resendCode() {
    if (!newEmail || countdown.remaining > 0 || resend.isPending) return
    setError(null)
    setNotice(null)
    resend.mutate(newEmail, {
      onSuccess: (started) => {
        countdown.start(RESEND_COOLDOWN_SECONDS)
        setCode(emptyCode())
        setNotice(`We sent a new code to ${started.new_email_masked}.`)
        focusFirstDigit()
      },
      onError: (failure) => {
        if (isStepUpCancelled(failure)) return
        if (isApiError(failure) && failure.status === 429) countdown.start(failure.retryAfter ?? RESEND_COOLDOWN_SECONDS)
        setError(describeError(failure))
      },
    })
  }

  return (
    <Modal width={540} onClose={onClose}>
      <ModalHeader
        title="Check your new email"
        description={
          <>
            Enter the 6-digit code we sent to <strong className="font-semibold text-ink-900">{sentTo}</strong>.
          </>
        }
      />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit(code)
        }}
        aria-busy={confirm.isPending}
        className="flex w-full flex-col gap-4 p-6"
      >
        <div className="flex w-full flex-col items-center gap-3">
          <OtpInput
            ref={otpRef}
            value={code}
            onChange={(next) => {
              setCode(next)
              if (error) setError(null)
              if (next.every(Boolean)) submit(next)
            }}
            invalid={Boolean(error)}
            describedBy={error ? messageId : undefined}
            autoFocus
          />
          <p id={messageId} role="alert" className="w-full text-center text-sm leading-5 text-destructive empty:hidden">
            {error}
          </p>
          <p className="w-full text-center text-sm leading-5 text-ink-600 empty:hidden" aria-live="polite">
            {notice}
          </p>
          <p className="w-full text-center text-sm leading-5 text-ink-600">
            {!newEmail ? (
              <>
                Didn&apos;t get a code?{" "}
                <button type="button" onClick={onRestart} className="underline hover:text-ink-900">
                  Start again
                </button>
                .
              </>
            ) : countdown.remaining > 0 ? (
              <>
                Didn&apos;t get a code? You can resend in{" "}
                <span className="font-medium text-ink-900 tabular-nums">{formatSeconds(countdown.remaining)}</span>.
              </>
            ) : (
              <>
                Didn&apos;t get a code?{" "}
                <button type="button" onClick={resendCode} disabled={resend.isPending} className="underline hover:text-ink-900 disabled:opacity-60">
                  {resend.isPending ? "Sending…" : "Click to resend"}
                </button>
                .
              </>
            )}
          </p>
        </div>
        <Button type="submit" variant="brand" size="xl" disabled={code.some((digit) => !digit) || confirm.isPending}>
          {confirm.isPending ? "Checking…" : "Confirm new email"}
        </Button>
      </form>
    </Modal>
  )
}
