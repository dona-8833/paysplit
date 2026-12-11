import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Navigate, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { isApiError } from "@/lib/api-client"

import { CodeField } from "../../components/CodeField"
import { startAdminSession } from "../../lib/admin-session"
import { codePayload, emptyCode, type CodeValue } from "../../lib/code"
import { verifyMfa } from "../api"
import { AdminAuthLayout } from "../components/AdminAuthLayout"
import { adminAuthMessage } from "../errors"
import { currentMfaFlow, endMfaFlow, mfaFlowExpired } from "../flow"

const EXPIRED_PATH = "/admin/sign-in?reason=mfa_expired"

/** /admin/sign-in/verify: a 6-digit authenticator code, or a recovery code. */
export function VerifyPage() {
  const flow = currentMfaFlow()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [code, setCode] = useState<CodeValue>(emptyCode)
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!flow) return <Navigate to={mfaFlowExpired() ? EXPIRED_PATH : "/admin/sign-in"} replace />
  if (flow.next === "mfa_enrol") return <Navigate to="/admin/sign-in/enrol" replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    const active = currentMfaFlow()
    if (busy) return
    if (!active) {
      navigate(EXPIRED_PATH, { replace: true })
      return
    }
    const payload = codePayload(code)
    if (!payload) {
      setFieldError(code.kind === "totp" ? "Enter the 6-digit code from your authenticator app" : "Enter a recovery code like abcd-1234")
      return
    }
    setBusy(true)
    setFieldError(undefined)
    setFormError(null)
    try {
      const session = await verifyMfa(active.mfaToken, payload)
      endMfaFlow()
      startAdminSession(queryClient, session)
      navigate(active.from, { replace: true })
    } catch (error) {
      setBusy(false)
      setCode(code.kind === "totp" ? emptyCode() : { kind: "recovery", text: "" })
      if (isApiError(error) && error.code === "MFA_TOKEN_EXPIRED") {
        endMfaFlow({ timedOut: true })
        navigate(EXPIRED_PATH, { replace: true })
      } else if (isApiError(error) && error.code === "INVALID_CODE") setFieldError(adminAuthMessage(error))
      else setFormError(adminAuthMessage(error))
    }
  }

  return (
    <AdminAuthLayout page="Two-step sign-in" title="Enter your code" description="Open your authenticator app and enter the 6-digit code for PaySplit Admin.">
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" aria-busy={busy}>
        <CodeField value={code} onChange={setCode} error={fieldError} allowRecovery autoFocus disabled={busy} />
        <FormAlert message={formError} />
        <Button type="submit" variant="brand" size="xl" disabled={busy}>
          {busy ? "Checking…" : "Verify"}
        </Button>
      </form>
    </AdminAuthLayout>
  )
}
