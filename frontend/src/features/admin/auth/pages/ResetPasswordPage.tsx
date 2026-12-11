import { useEffect, useState, type FormEvent } from "react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { isApiError } from "@/lib/api-client"

import { CodeField } from "../../components/CodeField"
import { PasswordFields, type PasswordPair } from "../../components/PasswordFields"
import { codePayload, emptyCode, type CodeValue } from "../../lib/code"
import { checkResetToken, resetPassword } from "../api"
import { AdminAuthLayout } from "../components/AdminAuthLayout"
import { adminAuthMessage, checkPasswordPair, serverFields } from "../errors"
import { forgetHashToken, takeHashToken } from "../flow"

type State = { kind: "checking" } | { kind: "invalid" } | { kind: "form"; emailMasked: string } | { kind: "done" } | { kind: "error"; error: unknown }

const PATH = "/admin/reset-password"

/**
 * /admin/reset-password#token=…: the token is read from the hash and the hash removed from the URL at
 * once; then the link is checked, and a new password is set with an authenticator or recovery code.
 */
export function ResetPasswordPage() {
  const [token] = useState(() => takeHashToken(PATH))
  const [state, setState] = useState<State>(() => (token ? { kind: "checking" } : { kind: "invalid" }))
  const [passwords, setPasswords] = useState<PasswordPair>({ new_password: "", confirm_password: "" })
  const [code, setCode] = useState<CodeValue>(emptyCode)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return
    let live = true
    checkResetToken(token)
      .then((result) => live && setState(result.valid ? { kind: "form", emailMasked: result.email_masked } : { kind: "invalid" }))
      .catch((error: unknown) => {
        if (!live) return
        setState(isApiError(error) && error.code === "RESET_LINK_INVALID" ? { kind: "invalid" } : { kind: "error", error })
      })
    return () => {
      live = false
    }
  }, [token])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !token) return
    const fieldErrors: Record<string, string | undefined> = { ...checkPasswordPair(passwords) }
    const secret = codePayload(code)
    if (!secret) fieldErrors.code = code.kind === "totp" ? "Enter the 6-digit code from your authenticator app" : "Enter a recovery code like abcd-1234"
    if (Object.keys(fieldErrors).length) {
      setErrors(fieldErrors)
      return
    }
    setBusy(true)
    setErrors({})
    try {
      await resetPassword({ token, ...passwords, ...secret })
      forgetHashToken()
      setPasswords({ new_password: "", confirm_password: "" })
      setState({ kind: "done" })
    } catch (error) {
      setBusy(false)
      setCode(emptyCode())
      const fields = serverFields(error)
      if (fields) setErrors(fields)
      else if (isApiError(error) && error.code === "RESET_LINK_INVALID") setState({ kind: "invalid" })
      else if (isApiError(error) && error.code === "INVALID_CODE") setErrors({ code: adminAuthMessage(error) })
      else setErrors({ form: adminAuthMessage(error) })
    }
  }

  if (state.kind === "invalid") {
    return (
      <AdminAuthLayout page="Reset password" title="Reset your password">
        <p role="alert" className="text-sm leading-5 text-[#171918]">
          This link is invalid or has expired.
        </p>
        <Link to="/admin/forgot-password" className="self-start text-sm font-medium text-blue-500 hover:underline">
          Request a new link
        </Link>
      </AdminAuthLayout>
    )
  }
  if (state.kind === "done") {
    return (
      <AdminAuthLayout page="Password reset" title="Password reset">
        <p role="status" className="text-sm leading-5 text-[#171918]">
          Password reset. Sign in with your new password.
        </p>
        <Button asChild variant="brand" size="xl">
          <Link to="/admin/sign-in">Sign in</Link>
        </Button>
      </AdminAuthLayout>
    )
  }
  return (
    <AdminAuthLayout
      page="Reset password"
      title="Choose a new password"
      description={state.kind === "form" ? <>For {state.emailMasked}</> : undefined}
    >
      {state.kind === "checking" && (
        <p role="status" className="text-sm text-[#555653]">
          Checking your link…
        </p>
      )}
      {state.kind === "error" && <FormAlert message={adminAuthMessage(state.error)} />}
      {state.kind === "form" && (
        <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" aria-busy={busy}>
          <PasswordFields value={passwords} onChange={setPasswords} errors={errors} />
          <CodeField value={code} onChange={setCode} error={errors.code ?? errors.recovery_code} allowRecovery />
          <FormAlert message={errors.form ?? null} />
          <Button type="submit" variant="brand" size="xl" disabled={busy}>
            {busy ? "Saving…" : "Reset password"}
          </Button>
        </form>
      )}
    </AdminAuthLayout>
  )
}
