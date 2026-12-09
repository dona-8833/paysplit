import { useState, type RefObject } from "react"
import { useNavigate } from "react-router"

import { useCountdown } from "@/hooks/useCountdown"
import { isApiError } from "@/lib/api-client"

import { describeError, INVALID_CODE_MESSAGE } from "../errors"
import { useResendVerification, useVerifyEmail } from "../hooks"
import { OTP_LENGTH, type WelcomeState } from "../schemas"

/** Seconds before "resend" is offered: on open and after every resend. */
export const RESEND_COOLDOWN_SECONDS = 60

const emptyCode = () => Array<string>(OTP_LENGTH).fill("")

/**
 * Verification-code entry, auto-submit, resend countdown and error handling (FR-01).
 * `otpRef` points at the code group so focus can return to the first box after a reset.
 */
export function useVerifyEmailFlow(email: string, otpRef: RefObject<HTMLDivElement | null>) {
  const navigate = useNavigate()
  const verify = useVerifyEmail()
  const resend = useResendVerification()
  const countdown = useCountdown(RESEND_COOLDOWN_SECONDS)
  const [code, setCode] = useState<string[]>(emptyCode)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function focusFirstDigit() {
    requestAnimationFrame(() => otpRef.current?.querySelector("input")?.focus())
  }

  function submit(digits: string[]) {
    if (verify.isPending || digits.some((digit) => !digit)) return
    setError(null)
    setNotice(null)
    verify.mutate(
      { email, code: digits.join("") },
      {
        onSuccess: ({ user }) => {
          navigate("/welcome", { replace: true, state: { firstName: user.first_name } satisfies WelcomeState })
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
      },
    )
  }

  function changeCode(next: string[]) {
    setCode(next)
    if (error) setError(null)
    // Auto-submit as soon as the sixth digit lands (typed or pasted).
    if (next.every(Boolean)) submit(next)
  }

  function resendCode() {
    if (countdown.remaining > 0 || resend.isPending) return
    setError(null)
    setNotice(null)
    resend.mutate(email, {
      onSuccess: () => {
        countdown.start(RESEND_COOLDOWN_SECONDS)
        setCode(emptyCode())
        setNotice(`We sent a new code to ${email}.`)
        focusFirstDigit()
      },
      onError: (failure) => {
        if (isApiError(failure) && failure.status === 429) {
          countdown.start(failure.retryAfter ?? RESEND_COOLDOWN_SECONDS)
        }
        setError(describeError(failure))
      },
    })
  }

  return {
    code,
    changeCode,
    submit: () => submit(code),
    complete: code.every(Boolean),
    verifying: verify.isPending,
    resending: resend.isPending,
    resendIn: countdown.remaining,
    resendCode,
    error,
    notice,
  }
}
