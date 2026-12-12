import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { useCountdown } from "@/hooks/useCountdown"
import { isApiError } from "@/lib/api-client"

import { useAdminToken } from "../../lib/admin-api-client"
import { signOutMessage, startAdminSession } from "../../lib/admin-session"
import { clock } from "../../lib/format"
import { signIn } from "../api"
import { AdminAuthLayout } from "../components/AdminAuthLayout"
import { adminAuthMessage, waitSeconds } from "../errors"
import { safeAdminReturn } from "../flow"
import { signInSchema, type SignInValues } from "../schemas"

/** /admin/sign-in (Figma admin "Welcome back!"): email and password, straight into the console (FR-29). */
export function SignInPage() {
  const token = useAdminToken()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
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
      const session = await signIn(email.trim(), password)
      form.reset({ email, password: "" })
      startAdminSession(queryClient, session)
      navigate(from, { replace: true })
    } catch (error) {
      form.setValue("password", "")
      const seconds = waitSeconds(error)
      if (isApiError(error) && (error.code === "ADMIN_LOCKED" || error.status === 429) && seconds) wait.start(seconds)
      setFormError(adminAuthMessage(error))
    }
  })

  const waiting = wait.remaining > 0
  return (
    <AdminAuthLayout page="Sign in" title="Welcome back!" description="Please enter your details, to log in to your account">
      {notice && (
        <p role="status" className="rounded-[12px] bg-[#eaf3fc] px-4 py-3 text-sm leading-5 text-[#1d5f8b]">
          {notice}
        </p>
      )}
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col" aria-busy={isSubmitting}>
        <div className="flex flex-col gap-4">
          <TextField
            label="Email"
            type="email"
            autoComplete="username"
            autoFocus
            placeholder="Enter your email"
            error={errors.email?.message}
            {...form.register("email")}
          />
          <TextField
            label="Password"
            revealable
            autoComplete="current-password"
            placeholder="••••••"
            error={errors.password?.message}
            {...form.register("password")}
          />
        </div>
        <Link to="/admin/forgot-password" className="mt-4 self-end text-sm leading-5 font-medium text-blue-500 hover:underline">
          Forgot password
        </Link>
        {formError && (
          <div className="mt-4">
            <FormAlert message={formError} />
          </div>
        )}
        <hr className="mt-7 border-t border-[#e4e4e4] sm:-mx-5" />
        <Button type="submit" variant="brand" size="xl" className="mt-5" disabled={isSubmitting || waiting}>
          {isSubmitting ? "Signing in…" : waiting ? `Try again in ${clock(wait.remaining)}` : "Confirm"}
        </Button>
      </form>
    </AdminAuthLayout>
  )
}
