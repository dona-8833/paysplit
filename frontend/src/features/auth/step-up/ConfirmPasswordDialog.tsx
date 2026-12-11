import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { useCountdown } from "@/hooks/useCountdown"
import { INVALID_PASSWORD, isApiError } from "@/lib/api-client"

import { FormAlert } from "../components/FormAlert"
import { describeError } from "../errors"
import { requestStepUp, type StepUpGrant } from "./step-up"

const STEP_UP_WHY = "We ask for your password before changes that affect your account's security."

type ConfirmPasswordDialogProps = {
  onConfirmed: (grant: StepUpGrant) => void
  onCancel: () => void
}

/**
 * "Confirm it's you": the password, sent to POST /auth/step-up. The password lives only in this
 * dialog's state (never a query or mutation cache) and goes when the dialog closes.
 */
export function ConfirmPasswordDialog({ onConfirmed, onCancel }: ConfirmPasswordDialogProps) {
  const [password, setPassword] = useState("")
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const wait = useCountdown()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || wait.remaining > 0) return
    if (!password) {
      setFieldError("Enter your password")
      return
    }
    setPending(true)
    setFieldError(undefined)
    setFormError(null)
    try {
      const grant = await requestStepUp(password)
      setPassword("")
      onConfirmed(grant)
    } catch (error) {
      setPending(false)
      if (isApiError(error) && error.code === INVALID_PASSWORD) {
        setPassword("")
        setFieldError("That password isn't right. Try again.")
        return
      }
      if (isApiError(error) && error.status === 429 && error.retryAfter) wait.start(error.retryAfter)
      setFormError(describeError(error))
    }
  }

  const waiting = wait.remaining > 0
  return (
    <Modal width={480} onClose={onCancel}>
      <ModalHeader title="Confirm it's you" description="Enter your password to continue." />
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="flex w-full flex-col" aria-busy={pending}>
        <div className="flex flex-col gap-4 px-6">
          <TextField
            label="Password"
            revealable
            autoComplete="current-password"
            value={password}
            error={fieldError}
            onChange={(event) => {
              setPassword(event.target.value)
              setFieldError(undefined)
            }}
          />
          <details className="font-inter text-sm leading-5 text-ink-600">
            <summary className="w-fit cursor-pointer font-medium text-blue-500 underline-offset-2 hover:underline">
              Why am I being asked?
            </summary>
            <p className="mt-2">{STEP_UP_WHY}</p>
          </details>
          {/* Fixed text from the 429 (with its wait); the ticking countdown is on the button, not in the alert. */}
          <FormAlert message={formError} />
        </div>
        <ModalActions className="flex-col sm:flex-row">
          <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={pending || waiting}>
            {pending ? "Checking…" : waiting ? `Try again in ${wait.remaining}s` : "Continue"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
