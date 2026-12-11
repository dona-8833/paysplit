import { useEffect, useId, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { Link, Navigate, useLocation, useNavigate } from "react-router"
import { Globe } from "lucide-react"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { describeError } from "@/features/auth/errors"
import { clearLocalSession, useAccessToken, useLogin, useSessionChecked } from "@/features/auth/hooks"
import { loginSchema, type LoginInput, type LoginValues } from "@/features/auth/schemas"
import { isApiError, restoreSession } from "@/lib/api-client"

import { getAdminMe } from "../api"
import { adminReturnPath, type AdminLoginState } from "../paths"
import { adminKeys, isNotAdmin } from "../hooks"

export const NOT_ADMIN_MESSAGE = "This account doesn't have access to the admin console."

/** Admin sign-in (Figma "Admin / Log in"): the regular sign-in, then a check for an admin role. */
export function AdminLoginPage() {
  const alertId = useId()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const state = (useLocation().state ?? null) as AdminLoginState | null
  const returnTo = adminReturnPath(state?.from)
  const token = useAccessToken()
  const checked = useSessionChecked()
  const login = useLogin()
  const [formError, setFormError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const form = useForm<LoginInput, unknown, LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } })
  const { errors, isSubmitting } = form.formState

  useEffect(() => {
    if (!token && !checked) void restoreSession()
  }, [token, checked])

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    setChecking(true)
    try {
      await login.mutateAsync(values)
      try {
        await queryClient.fetchQuery({ queryKey: adminKeys.me, queryFn: getAdminMe })
      } catch (error) {
        // A valid account without an admin role: don't keep a session the console can't use.
        if (isNotAdmin(error)) {
          clearLocalSession(queryClient)
          form.resetField("password")
          setFormError(NOT_ADMIN_MESSAGE)
          return
        }
        throw error
      }
      navigate(returnTo, { replace: true })
    } catch (error) {
      if (isApiError(error) && error.code === "INVALID_CREDENTIALS") {
        form.resetField("password")
        form.setFocus("password")
      }
      setFormError(describeError(error))
    } finally {
      setChecking(false)
    }
  })

  // Already signed in (e.g. the refresh cookie restored a session): go straight in; the console
  // itself refuses a non-admin session.
  if (token && !checking && !login.isPending) return <Navigate to={returnTo} replace />

  const pending = checking || login.isPending || isSubmitting

  return (
    <div className="flex min-h-screen flex-col bg-[#fbfdff] font-inter text-[#171918] [color-scheme:light]">
      <header className="flex h-[72px] items-center border-b border-[#e4e4e4] bg-[#fff] px-6 md:px-9">
        <Link to="/admin/login" className="flex items-center gap-[9px]">
          <img src="/images/app/paysplit-icon-30.svg" alt="" width={30} height={30} className="block size-[30px]" />
          <span className="text-base font-medium">Paysplit</span>
          <span className="sr-only">Admin</span>
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center bg-[#fff] px-4 py-12">
        <form noValidate onSubmit={onSubmit} aria-busy={pending} aria-describedby={formError ? alertId : undefined} className="flex w-full max-w-[540px] flex-col items-center">
          <div className="flex flex-col items-center gap-1 text-center">
            <h1 className="text-2xl leading-8 text-[#000]">Welcome back!</h1>
            <p className="text-sm leading-5 text-ink-700">Please enter your details, to log in to your account</p>
          </div>
          <div className="mt-6 flex w-full flex-col gap-4 px-6">
            <TextField label="Email" type="email" autoComplete="email" inputMode="email" placeholder="Enter your email" error={errors.email?.message} {...form.register("email")} />
            <TextField label="Password" autoComplete="current-password" placeholder="******" revealable error={errors.password?.message} {...form.register("password")} />
            <FormAlert id={alertId} message={formError} />
          </div>
          <hr className="mt-6 w-full border-t border-[#e4e4e4]" />
          <div className="mt-6 w-full px-6">
            <Button type="submit" variant="brand" size="xl" disabled={pending}>
              {pending ? "Signing in…" : "Confirm"}
            </Button>
          </div>
        </form>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e4e4e4] bg-[#fff] px-6 py-6 text-sm md:px-9">
        <p>Paysplit {new Date().getFullYear()}</p>
        <p className="flex items-center gap-2">
          <Globe aria-hidden="true" className="size-4 text-[#727272]" strokeWidth={1.5} />
          <span>English</span>
          <span className="text-[#727272]">Nigeria</span>
        </p>
      </footer>
    </div>
  )
}
