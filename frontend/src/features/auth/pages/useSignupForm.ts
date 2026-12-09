import { useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useLocation, useNavigate } from "react-router"

import { isApiError } from "@/lib/api-client"

import { describeError } from "../errors"
import { useRegister } from "../hooks"
import {
  checkPasswordRules,
  REGISTER_FIELDS,
  registerSchema,
  type RegisterField,
  type RegisterInput,
  type RegisterValues,
  type VerifyEmailState,
} from "../schemas"

function isRegisterField(key: string): key is RegisterField {
  return (REGISTER_FIELDS as readonly string[]).includes(key)
}

/** Sign-up form state, submission and server-error mapping (FR-01). */
export function useSignupForm() {
  const navigate = useNavigate()
  // Coming back from the verify step to correct the email: keep what was typed (never the password).
  const previous = (useLocation().state ?? null) as VerifyEmailState | null
  const [formError, setFormError] = useState<string | null>(null)
  const registerMutation = useRegister()

  const form = useForm<RegisterInput, unknown, RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      first_name: previous?.firstName ?? "",
      last_name: previous?.lastName ?? "",
      email: previous?.email ?? "",
      password: "",
      confirm_password: "",
    },
    shouldFocusError: true,
  })

  function applyServerError(error: unknown) {
    const fields = isApiError(error) && error.status === 422 ? error.fields : null
    const matched = Object.entries(fields ?? {}).filter(([key]) => isRegisterField(key))
    if (matched.length === 0) {
      setFormError(describeError(error))
      return
    }
    // Errors arrive in field order from the form; focus the first one in the form's order.
    const ordered = REGISTER_FIELDS.filter((field) => matched.some(([key]) => key === field))
    ordered.forEach((field, index) => {
      form.setError(field, { type: "server", message: fields![field] }, { shouldFocus: index === 0 })
    })
    const unmatched = Object.keys(fields ?? {}).filter((key) => !isRegisterField(key))
    if (unmatched.length > 0) setFormError(describeError(error))
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      const { email } = await registerMutation.mutateAsync(values)
      const state: VerifyEmailState = { email, firstName: values.first_name, lastName: values.last_name }
      navigate("/verify-email", { state })
    } catch (error) {
      applyServerError(error)
    }
  })

  const [password = "", email = ""] = useWatch({ control: form.control, name: ["password", "email"] })

  return {
    form,
    onSubmit,
    formError,
    pending: registerMutation.isPending || form.formState.isSubmitting,
    passwordRules: checkPasswordRules(password, email),
  }
}
