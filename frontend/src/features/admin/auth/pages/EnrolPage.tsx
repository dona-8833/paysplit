import { useEffect, useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Navigate, useNavigate } from "react-router"
import QRCode from "qrcode"

import { CopyButton } from "@/components/common/CopyButton"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { isApiError } from "@/lib/api-client"

import { CodeField } from "../../components/CodeField"
import { RecoveryCodes } from "../../components/RecoveryCodes"
import { startAdminSession } from "../../lib/admin-session"
import { codePayload, emptyCode, type CodeValue } from "../../lib/code"
import { groupSecret } from "../../lib/format"
import { confirmEnrolment, startEnrolment } from "../api"
import { AdminAuthLayout } from "../components/AdminAuthLayout"
import { adminAuthMessage } from "../errors"
import { currentMfaFlow, endMfaFlow, enrolStartOnce, mfaFlowExpired } from "../flow"
import type { EnrolStart } from "../schemas"

const EXPIRED_PATH = "/admin/sign-in?reason=mfa_expired"

/**
 * /admin/sign-in/enrol: scan the QR code (drawn here from otpauth_uri, nothing leaves the browser),
 * confirm a code, then save the recovery codes, shown once. The secret, the codes and the MFA token
 * live only in this page's state and are dropped when it closes.
 */
export function EnrolPage() {
  const flow = currentMfaFlow()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [setup, setSetup] = useState<(EnrolStart & { qr: string }) | null>(null)
  const [setupError, setSetupError] = useState<unknown>(null)
  const [code, setCode] = useState<CodeValue>(emptyCode)
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [from] = useState(() => flow?.from ?? "/admin")
  const mfaToken = flow?.mfaToken

  useEffect(() => {
    if (!mfaToken) return
    let live = true
    enrolStartOnce(mfaToken, () => startEnrolment(mfaToken))
      .then(async (result) => {
        const qr = await QRCode.toDataURL(result.otpauth_uri, { margin: 1, width: 192 })
        if (live) setSetup({ ...result, qr })
      })
      .catch((error: unknown) => {
        if (!live) return
        if (isApiError(error) && error.code === "MFA_TOKEN_EXPIRED") {
          endMfaFlow({ timedOut: true })
          navigate(EXPIRED_PATH, { replace: true })
        } else setSetupError(error)
      })
    return () => {
      live = false
    }
  }, [mfaToken, navigate])

  if (codes) {
    return (
      <AdminAuthLayout page="Save your recovery codes" title="Save your recovery codes">
        <RecoveryCodes
          codes={codes}
          onDone={() => {
            setCodes(null)
            navigate(from, { replace: true })
          }}
        />
      </AdminAuthLayout>
    )
  }

  if (!flow) return <Navigate to={mfaFlowExpired() ? EXPIRED_PATH : "/admin/sign-in"} replace />
  if (flow.next === "mfa_verify") return <Navigate to="/admin/sign-in/verify" replace />

  async function confirm(event: FormEvent) {
    event.preventDefault()
    const active = currentMfaFlow()
    if (busy) return
    if (!active) {
      navigate(EXPIRED_PATH, { replace: true })
      return
    }
    const payload = codePayload(code)
    if (!payload || !("code" in payload)) {
      setFieldError("Enter the 6-digit code from your authenticator app")
      return
    }
    setBusy(true)
    setFieldError(undefined)
    setFormError(null)
    try {
      const result = await confirmEnrolment(active.mfaToken, payload.code)
      endMfaFlow()
      startAdminSession(queryClient, result)
      setSetup(null)
      setCodes(result.recovery_codes)
    } catch (error) {
      setBusy(false)
      setCode(emptyCode())
      if (isApiError(error) && error.code === "MFA_TOKEN_EXPIRED") {
        endMfaFlow({ timedOut: true })
        navigate(EXPIRED_PATH, { replace: true })
      } else if (isApiError(error) && error.code === "INVALID_CODE") setFieldError(adminAuthMessage(error))
      else setFormError(adminAuthMessage(error))
    }
  }

  return (
    <AdminAuthLayout page="Set up two-step sign-in" title="Set up two-step sign-in">
      <ol className="flex flex-col gap-6">
        <li className="flex flex-col gap-3">
          <h2 className="text-base font-medium">1. Add PaySplit Admin to your authenticator app</h2>
          <p className="text-sm leading-5 text-[#555653]">
            Scan this with an authenticator app such as Google Authenticator or Microsoft Authenticator.
          </p>
          {setupError ? (
            <FormAlert message={adminAuthMessage(setupError)} />
          ) : !setup ? (
            <div role="status" aria-label="Preparing your QR code" className="size-48 animate-pulse rounded-[12px] bg-[#efefef]" />
          ) : (
            <>
              <img
                src={setup.qr}
                width={192}
                height={192}
                alt={`QR code to add ${setup.account_label} (${setup.issuer}) to your authenticator app`}
                className="size-48 self-center rounded-[12px] border border-[#e4e4e4]"
              />
              <div className="flex flex-col gap-1">
                <span className="text-sm text-[#555653]">Can&apos;t scan it? Enter this key instead:</span>
                <span className="flex items-center gap-2">
                  <code className="rounded-[8px] bg-[#f2f4f7] px-3 py-2 font-mono text-base tracking-wide">{groupSecret(setup.secret_base32)}</code>
                  <CopyButton value={setup.secret_base32} label="setup key" />
                </span>
              </div>
            </>
          )}
        </li>
        <li>
          <form noValidate onSubmit={(event) => void confirm(event)} className="flex flex-col gap-4" aria-busy={busy}>
            <h2 className="text-base font-medium">2. Enter the code it shows</h2>
            <CodeField value={code} onChange={setCode} error={fieldError} disabled={busy || !setup} />
            <FormAlert message={formError} />
            <Button type="submit" variant="brand" size="xl" disabled={busy || !setup}>
              {busy ? "Checking…" : "Confirm"}
            </Button>
          </form>
        </li>
      </ol>
    </AdminAuthLayout>
  )
}
