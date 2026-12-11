import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useLocation, useNavigate } from "react-router"

import { isApiError } from "@/lib/api-client"

import { describeError } from "../errors"
import { useLogin, useResendVerification } from "../hooks"
import { loginSchema, type LoginInput, type LoginState, type LoginValues, type VerifyEmailState } from "../schemas"

/** Sign-in refused with 403 ACCOUNT_CLOSED and no message from the server. */
export const ACCOUNT_CLOSED_MESSAGE = "This account is closed. Contact support if you need help."

/** Only same-app paths are followed after sign-in, never another site. */
export function safeReturnPath(from: string | undefined) {
  return from && from.startsWith("/") && !from.startsWith("//") ? from : "/dashboard"
}

/** Log-in form state, submission and server-error handling. */
export function useLoginForm() {
  const navigate = useNavigate()
  const state = (useLocation().state ?? null) as LoginState | null
  const [formError, setFormError] = useState<string | null>(null)
  const loginMutation = useLogin()
  const resend = useResendVerification()

  const form = useForm<LoginInput, unknown, LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: state?.email ?? "", password: "" },
    shouldFocusError: true,
  })

  async function handleError(error: unknown, email: string) {
    if (isApiError(error) && error.code === "EMAIL_NOT_VERIFIED") {
      // Right password, unverified email: send a fresh code and pick up at the verify step.
      await resend.mutateAsync(email).catch(() => undefined)
      const verifyState: VerifyEmailState = { email }
      navigate("/verify-email", { state: verifyState })
      return
    }
    if (isApiError(error) && error.code === "ACCOUNT_CLOSED") {
      form.resetField("password")
      setFormError(error.message || ACCOUNT_CLOSED_MESSAGE)
      return
    }
    if (isApiError(error) && error.code === "INVALID_CREDENTIALS") {
      form.resetField("password")
      form.setFocus("password")
    }
    setFormError(describeError(error))
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await loginMutation.mutateAsync(values)
      navigate(safeReturnPath(state?.from), { replace: true })
    } catch (error) {
      await handleError(error, values.email)
    }
  })

  return {
    form,
    onSubmit,
    formError,
    returnTo: safeReturnPath(state?.from),
    pending: loginMutation.isPending || resend.isPending || form.formState.isSubmitting,
  }
}
