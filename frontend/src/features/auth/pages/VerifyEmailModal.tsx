import { useId, useRef, type FormEvent } from "react"
import { Link, Navigate, useLocation, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalHeader } from "@/components/ui/modal"
import { OtpInput } from "@/components/ui/otp-input"

import type { VerifyEmailState } from "../schemas"
import { useVerifyEmailFlow } from "./useVerifyEmailFlow"

function formatSeconds(total: number) {
  const minutes = Math.floor(total / 60)
  const seconds = String(total % 60).padStart(2, "0")
  return `${minutes}:${seconds}`
}

export function VerifyEmailModal() {
  const state = (useLocation().state ?? null) as VerifyEmailState | null
  // The email travels in router state, never the URL; without it there is nothing to verify.
  if (!state?.email) return <Navigate to="/signup" replace />
  return <VerifyEmailForm signup={state} />
}

function VerifyEmailForm({ signup }: { signup: VerifyEmailState }) {
  const navigate = useNavigate()
  const messageId = useId()
  const otpRef = useRef<HTMLDivElement>(null)
  const flow = useVerifyEmailFlow(signup.email, otpRef)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    flow.submit()
  }

  return (
    <Modal onClose={() => navigate("/")}>
      <ModalHeader
        title="Please check your email"
        description={
          <>
            We&apos;ve sent a code to <strong className="font-semibold text-ink-900">{signup.email}</strong>.{" "}
            <Link to="/signup" state={signup} className="font-medium text-blue-500 underline">
              Wrong email? Change it
            </Link>
          </>
        }
      />
      <form noValidate onSubmit={handleSubmit} aria-busy={flow.verifying} className="flex w-full flex-col gap-4 p-6">
        <div className="flex w-full flex-col items-center gap-3">
          <OtpInput
            ref={otpRef}
            value={flow.code}
            onChange={flow.changeCode}
            invalid={Boolean(flow.error)}
            describedBy={flow.error ? messageId : undefined}
            autoFocus
          />
          <p id={messageId} role="alert" className="w-full text-center text-sm leading-5 text-destructive empty:hidden">
            {flow.error}
          </p>
          <p className="w-full text-center text-sm leading-5 text-ink-600 empty:hidden" aria-live="polite">
            {flow.notice}
          </p>
          {/* Not a live region: the countdown would otherwise be announced every second. */}
          <p className="w-full text-center text-sm leading-5 text-ink-600">
            {flow.resendIn > 0 ? (
              <>
                Didn’t get a code? You can resend in{" "}
                <span className="font-medium text-ink-900 tabular-nums">{formatSeconds(flow.resendIn)}</span>.
              </>
            ) : (
              <>
                Didn’t get a code?{" "}
                <button
                  type="button"
                  onClick={flow.resendCode}
                  disabled={flow.resending}
                  className="underline hover:text-ink-900 disabled:opacity-60"
                >
                  {flow.resending ? "Sending…" : "Click to resend"}
                </button>
                .
              </>
            )}
          </p>
        </div>
        <Button type="submit" variant="brand" size="xl" disabled={!flow.complete || flow.verifying}>
          {flow.verifying ? "Verifying…" : "Verify email"}
        </Button>
      </form>
    </Modal>
  )
}
