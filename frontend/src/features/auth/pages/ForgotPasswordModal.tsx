import { useId, useState, type FormEvent } from "react"
import { Link, useLocation, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"

import { forgotPassword } from "../api"
import { FormAlert } from "../components/FormAlert"
import { describeError } from "../errors"
import { isEmail } from "../schemas"

/**
 * /forgot-password: asks for the account's email and sends a reset link. The reply is the same
 * whether or not the email has an account, so the page never says which.
 */
export function ForgotPasswordModal() {
  const navigate = useNavigate()
  const alertId = useId()
  const location = useLocation()
  const initial = (location.state as { email?: unknown } | null)?.email
  const [email, setEmail] = useState(typeof initial === "string" ? initial : "")
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    const value = email.trim()
    if (!value) return setFieldError("Enter your email")
    if (!isEmail(value)) return setFieldError("Enter a valid email address")
    setFieldError(undefined)
    setFormError(null)
    setPending(true)
    try {
      await forgotPassword(value)
      setSentTo(value)
    } catch (error) {
      setFormError(describeError(error))
    } finally {
      setPending(false)
    }
  }

  if (sentTo) {
    return (
      <Modal onClose={() => navigate("/")}>
        <ModalHeader
          title="Check your email"
          description={
            <>
              If <span className="font-medium text-ink-900">{sentTo}</span> has a PaySplit account, we&apos;ve sent it a
              link to reset your password. The link works for 30 minutes.
            </>
          }
        />
        <ModalActions>
          <Button asChild variant="brand" size="xl">
            <Link to="/login" state={{ email: sentTo }}>
              Back to log in
            </Link>
          </Button>
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="text-sm leading-5 font-medium text-blue-500 hover:underline"
          >
            Didn&apos;t get it? Send again
          </button>
        </ModalActions>
      </Modal>
    )
  }

  return (
    <Modal onClose={() => navigate("/")}>
      <ModalHeader title="Forgot password?" description="Enter your account's email and we'll send you a reset link." />
      <form
        noValidate
        onSubmit={(event) => void submit(event)}
        aria-busy={pending}
        aria-describedby={formError ? alertId : undefined}
        className="flex w-full flex-col items-center"
      >
        <div className="flex w-full flex-col gap-5 px-6">
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="Enter your email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldError}
          />
          <FormAlert id={alertId} message={formError} />
        </div>
        <ModalActions>
          <Button type="submit" variant="brand" size="xl" disabled={pending}>
            {pending ? "Sending…" : "Send reset link"}
          </Button>
          <p className="text-center text-base leading-normal whitespace-nowrap text-[#6c6c6c]">
            Remembered it?{" "}
            <Link to="/login" className="font-semibold text-blue-500 underline">
              Log in
            </Link>
          </p>
        </ModalActions>
      </form>
    </Modal>
  )
}
