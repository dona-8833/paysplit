import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { useCountdown } from "@/hooks/useCountdown"
import { isApiError } from "@/lib/api-client"

import { useAdminToken } from "../../lib/admin-api-client"
import { signOutMessage } from "../../lib/admin-session"
import { clock } from "../../lib/format"
import { signIn } from "../api"
import { AdminAuthLayout } from "../components/AdminAuthLayout"
import { adminAuthMessage, waitSeconds } from "../errors"
import { safeAdminReturn, startMfaFlow } from "../flow"
import { signInSchema, type SignInValues } from "../schemas"

/** /admin/sign-in: email and password, then the authenticator step (FR-29). */
export function SignInPage() {
  const token = useAdminToken()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const notice = signOutMessage(params.get("reason"))
  const from = safeAdminReturn((location.state as { from?: unknown } | null)?.from)
  const [formError, setFormError] = useState<string | null>(null)
  const wait = useCountdown()
  const form = useForm<SignInValues>({ resolver: zodResolver(signInSchema), defaultValues: { email: "", password: "" } })
  const { errors, isSubmitting } = form.formState

  if (token) return <Navigate to={from} replace />

  const onSubmit = form.handleSubmit(async ({ email, password }) => {
    setFormError(null)
    try {
      const result = await signIn(email.trim(), password)
      form.reset({ email, password: "" })
      startMfaFlow({ mfaToken: result.mfa_token, next: result.next, expiresIn: result.expires_in, from })
      navigate(result.next === "mfa_enrol" ? "/admin/sign-in/enrol" : "/admin/sign-in/verify")
    } catch (error) {
      form.setValue("password", "")
      const seconds = waitSeconds(error)
      if (isApiError(error) && (error.code === "ADMIN_LOCKED" || error.status === 429) && seconds) wait.start(seconds)
      setFormError(adminAuthMessage(error))
    }
  })

  const waiting = wait.remaining > 0
  return (
    <AdminAuthLayout page="Sign in" title="Sign in to PaySplit Admin">
      {notice && (
        <p role="status" className="rounded-[12px] bg-[#eaf3fc] px-4 py-3 text-sm leading-5 text-[#1d5f8b]">
          {notice}
        </p>
      )}
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4" aria-busy={isSubmitting}>
        <TextField label="Email" type="email" autoComplete="username" autoFocus error={errors.email?.message} {...form.register("email")} />
        <TextField label="Password" revealable autoComplete="current-password" error={errors.password?.message} {...form.register("password")} />
        <FormAlert message={formError} />
        <Button type="submit" variant="brand" size="xl" disabled={isSubmitting || waiting}>
          {isSubmitting ? "Signing in…" : waiting ? `Try again in ${clock(wait.remaining)}` : "Sign in"}
        </Button>
      </form>
      <Link to="/admin/forgot-password" className="self-start text-sm font-medium text-blue-500 hover:underline">
        Forgot password?
      </Link>
    </AdminAuthLayout>
  )
}
