import { useState, type FormEvent } from "react"
import { useLocation, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalHeader } from "@/components/ui/modal"
import { OtpInput } from "@/components/ui/otp-input"
import { OTP_LENGTH, type SignupState } from "../schemas"

export function VerifyEmailModal() {
  const navigate = useNavigate()
  const signup = (useLocation().state ?? {}) as SignupState
  const [code, setCode] = useState<string[]>(() => Array(OTP_LENGTH).fill(""))
  const [resent, setResent] = useState(false)
  const complete = code.every(Boolean)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!complete) return
    navigate("/welcome", { state: signup })
  }

  return (
    <Modal onClose={() => navigate("/")}>
      <ModalHeader
        title="Please check your email"
        description={`We've sent a code to ${signup.contact ?? "your email"}`}
      />
      <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4 p-6">
        <div className="flex w-full flex-col items-center gap-3">
          <OtpInput value={code} onChange={setCode} />
          <p className="w-full text-center text-sm leading-5 text-ink-600" aria-live="polite">
            {resent ? (
              "A new code is on its way."
            ) : (
              <>
                Didn’t get a code?{" "}
                <button type="button" onClick={() => setResent(true)} className="underline hover:text-ink-900">
                  Click to resend
                </button>
                .
              </>
            )}
          </p>
        </div>
        <Button type="submit" variant="brand" size="xl" disabled={!complete}>
          Verify email
        </Button>
      </form>
    </Modal>
  )
}
