import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { isApiError, NETWORK_ERROR } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"

import { forgotPassword } from "../api"
import { AdminAuthLayout } from "../components/AdminAuthLayout"
import { forgotSchema } from "../schemas"

/** /admin/forgot-password. The answer is the same whether or not the email is an admin's. */
export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<{ email: string }>({ resolver: zodResolver(forgotSchema), defaultValues: { email: "" } })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setFormError(null)
    try {
      await forgotPassword(email.trim())
      setSent(true)
    } catch (error) {
      // Only "couldn't reach us" is worth saying; anything else gets the same neutral answer.
      if (isApiError(error) && (error.code === NETWORK_ERROR || error.status === 429)) setFormError(errorMessage(error))
      else setSent(true)
    }
  })

  return (
    <AdminAuthLayout page="Forgot password" title="Reset your password" description={sent ? undefined : "Enter your admin email and we'll send a reset link."}>
      {sent ? (
        <p role="status" className="text-sm leading-5 text-[#171918]">
          If that email belongs to an admin, we&apos;ve sent a reset link. It expires in 30 minutes.
        </p>
      ) : (
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4" aria-busy={isSubmitting}>
          <TextField label="Email" type="email" autoComplete="username" autoFocus error={errors.email?.message} {...form.register("email")} />
          <FormAlert message={formError} />
          <Button type="submit" variant="brand" size="xl" disabled={isSubmitting}>
            {isSubmitting ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
      <Link to="/admin/sign-in" className="self-start text-sm font-medium text-blue-500 hover:underline">
        Back to sign in
      </Link>
    </AdminAuthLayout>
  )
}
