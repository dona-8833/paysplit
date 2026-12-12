import { useEffect, useId, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { isApiError } from "@/lib/api-client"
import { forgetHashToken, takeHashToken } from "@/lib/hash-token"

import { checkResetToken, resetPassword } from "../api"
import { FormAlert } from "../components/FormAlert"
import { PasswordChecklist } from "../components/PasswordChecklist"
import { describeError } from "../errors"
import { PASSWORD_RULES } from "../schemas"

const PATH = "/reset-password"
/** The email isn't known here (only its masked form), so the server checks "not your email". */
const RULES = PASSWORD_RULES.filter((rule) => rule.id !== "not-email")

type State =
  | { kind: "checking" }
  | { kind: "invalid" }
  | { kind: "form"; emailMasked: string }
  | { kind: "done" }
  | { kind: "error"; message: string }

type Fields = { new_password?: string; confirm_password?: string }

/**
 * /reset-password#token=…: the emailed link. The token is taken from the hash (which is removed
 * from the address bar at once) and kept in memory only; the link is checked, then a new password
 * is set. Every device is signed out, so the user logs in again.
 */
export function ResetPasswordModal() {
  const navigate = useNavigate()
  const rulesId = useId()
  const alertId = useId()
  const [token] = useState(() => takeHashToken(PATH))
  const [state, setState] = useState<State>(() => (token ? { kind: "checking" } : { kind: "invalid" }))
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [errors, setErrors] = useState<Fields>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!token) return
    let live = true
    checkResetToken(token)
      .then((result) => live && setState(result.valid ? { kind: "form", emailMasked: result.email_masked } : { kind: "invalid" }))
      .catch((error: unknown) => {
        if (!live) return
        setState(
          isApiError(error) && error.code === "RESET_LINK_INVALID"
            ? { kind: "invalid" }
            : { kind: "error", message: describeError(error) },
        )
      })
    return () => {
      live = false
    }
  }, [token])

  const trimmed = password.trim()
  const rules = RULES.map((rule) => ({ ...rule, met: rule.test(trimmed, "") }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || !token) return
    const next: Fields = {}
    const failed = rules.find((rule) => !rule.met)
    if (!trimmed) next.new_password = "Enter a new password"
    else if (failed) next.new_password = failed.message
    if (!confirm.trim()) next.confirm_password = "Confirm your new password"
    else if (confirm.trim() !== trimmed) next.confirm_password = "Passwords do not match"
    setErrors(next)
    if (next.new_password || next.confirm_password) return
    setFormError(null)
    setPending(true)
    try {
      await resetPassword({ token, new_password: trimmed, confirm_password: confirm.trim() })
      forgetHashToken()
      setPassword("")
      setConfirm("")
      setState({ kind: "done" })
    } catch (error) {
      if (isApiError(error) && error.code === "RESET_LINK_INVALID") setState({ kind: "invalid" })
      else if (isApiError(error) && error.fields && Object.keys(error.fields).length > 0) setErrors(error.fields as Fields)
      else setFormError(describeError(error))
    } finally {
      setPending(false)
    }
  }

  const close = () => navigate("/")

  if (state.kind === "invalid") {
    return (
      <Modal onClose={close}>
        <ModalHeader
          title="This link has expired"
          description="Reset links work once, for 30 minutes. Ask for a new one and use the latest email."
        />
        <ModalActions>
          <Button asChild variant="brand" size="xl">
            <Link to="/forgot-password">Send a new link</Link>
          </Button>
        </ModalActions>
      </Modal>
    )
  }

  if (state.kind === "done") {
    return (
      <Modal onClose={close}>
        <ModalHeader
          title="Password updated"
          description="Your new password is set. For your security we've signed you out everywhere, so log in again."
        />
        <ModalActions>
          <Button asChild variant="brand" size="xl">
            <Link to="/login">Log in</Link>
          </Button>
        </ModalActions>
      </Modal>
    )
  }

  if (state.kind !== "form") {
    return (
      <Modal onClose={close} title="Reset your password">
        <div className="flex w-full flex-col items-center gap-3 p-8 text-center">
          {state.kind === "checking" ? (
            <p role="status" className="text-base text-ink-700">
              Checking your link…
            </p>
          ) : (
            <>
              <FormAlert message={state.message} />
              <Button asChild variant="light-outline">
                <Link to="/forgot-password">Send a new link</Link>
              </Button>
            </>
          )}
        </div>
      </Modal>
    )
  }

  return (
    <Modal onClose={close}>
      <ModalHeader title="Set a new password" description={`For ${state.emailMasked}`} />
      <form
        noValidate
        onSubmit={(event) => void submit(event)}
        aria-busy={pending}
        aria-describedby={formError ? alertId : undefined}
        className="flex w-full flex-col items-center"
      >
        <div className="flex w-full flex-col gap-4 px-6">
          <div className="flex w-full flex-col gap-2">
            <TextField
              label="New Password"
              autoComplete="new-password"
              placeholder="Enter a new password"
              revealable
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-describedby={rulesId}
              error={errors.new_password}
            />
            <PasswordChecklist id={rulesId} rules={rules} />
          </div>
          <TextField
            label="Confirm Password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            revealable
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            error={errors.confirm_password}
          />
          <FormAlert id={alertId} message={formError} />
        </div>
        <ModalActions>
          <Button type="submit" variant="brand" size="xl" disabled={pending}>
            {pending ? "Saving…" : "Reset password"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
