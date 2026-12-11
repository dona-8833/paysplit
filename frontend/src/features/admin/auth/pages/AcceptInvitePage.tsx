import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { isApiError } from "@/lib/api-client"

import { PasswordFields, type PasswordPair } from "../../components/PasswordFields"
import { acceptInvite } from "../api"
import { AdminAuthLayout } from "../components/AdminAuthLayout"
import { adminAuthMessage, checkPasswordPair, serverFields } from "../errors"
import { forgetHashToken, startMfaFlow, takeHashToken } from "../flow"

const PATH = "/admin/accept-invite"

/** /admin/accept-invite#token=…: set a password, then set up two-step sign-in. */
export function AcceptInvitePage() {
  const navigate = useNavigate()
  const [token] = useState(() => takeHashToken(PATH))
  const [invalid, setInvalid] = useState(!token)
  const [passwords, setPasswords] = useState<PasswordPair>({ new_password: "", confirm_password: "" })
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !token) return
    const fieldErrors = checkPasswordPair(passwords)
    if (fieldErrors) {
      setErrors(fieldErrors)
      return
    }
    setBusy(true)
    setErrors({})
    try {
      const result = await acceptInvite({ token, ...passwords })
      forgetHashToken()
      startMfaFlow({ mfaToken: result.mfa_token, next: "mfa_enrol", expiresIn: result.expires_in ?? 600, from: "/admin" })
      navigate("/admin/sign-in/enrol", { replace: true })
    } catch (error) {
      setBusy(false)
      const fields = serverFields(error)
      if (fields) setErrors(fields)
      else if (isApiError(error) && error.code === "INVITE_LINK_INVALID") setInvalid(true)
      else setErrors({ form: adminAuthMessage(error) })
    }
  }

  if (invalid) {
    return (
      <AdminAuthLayout page="Accept invite" title="Join PaySplit Admin">
        <p role="alert" className="text-sm leading-5 text-[#171918]">
          This invite link is invalid or has expired. Ask the admin who invited you to send a new one.
        </p>
        <Link to="/admin/sign-in" className="self-start text-sm font-medium text-blue-500 hover:underline">
          Go to sign in
        </Link>
      </AdminAuthLayout>
    )
  }
  return (
    <AdminAuthLayout page="Accept invite" title="Join PaySplit Admin" description="Choose a password. Next, you'll set up two-step sign-in.">
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" aria-busy={busy}>
        <PasswordFields value={passwords} onChange={setPasswords} errors={errors} />
        <FormAlert message={errors.form ?? null} />
        <Button type="submit" variant="brand" size="xl" disabled={busy}>
          {busy ? "Saving…" : "Continue"}
        </Button>
      </form>
    </AdminAuthLayout>
  )
}
