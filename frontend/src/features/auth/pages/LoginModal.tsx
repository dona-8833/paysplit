import { useEffect, useId } from "react"
import { Link, Navigate, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { restoreSession } from "@/lib/api-client"

import { FormAlert } from "../components/FormAlert"
import { useAccessToken, useSessionChecked } from "../hooks"
import { useLoginForm } from "./useLoginForm"

export function LoginModal() {
  const navigate = useNavigate()
  const alertId = useId()
  const token = useAccessToken()
  const checked = useSessionChecked()
  const { form, onSubmit, formError, pending, returnTo } = useLoginForm()
  const {
    register,
    formState: { errors },
  } = form

  // Someone with a live session (refresh cookie) who opens Log in goes straight back in.
  useEffect(() => {
    if (!token && !checked) void restoreSession()
  }, [token, checked])

  if (token && !pending) return <Navigate to={returnTo} replace />

  return (
    <Modal onClose={() => navigate("/")}>
      <ModalHeader title="Welcome back!" description="Please enter your details, to log in to your account" />
      <form
        noValidate
        onSubmit={onSubmit}
        aria-busy={pending}
        aria-describedby={formError ? alertId : undefined}
        className="flex w-full flex-col items-center"
      >
        <div className="flex w-full flex-col gap-5 px-6">
          <div className="flex w-full flex-col gap-4">
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="Enter your email"
              error={errors.email?.message}
              {...register("email")}
            />
            <TextField
              label="Password"
              autoComplete="current-password"
              placeholder="******"
              revealable
              error={errors.password?.message}
              {...register("password")}
            />
          </div>
          <div className="flex w-full items-center justify-end">
            <Link
              to="/forgot-password"
              onClick={(event) => {
                // Read the email when clicked: the field isn't controlled, so render-time state is stale.
                event.preventDefault()
                navigate("/forgot-password", { state: { email: form.getValues("email")?.trim() } })
              }}
              className="text-sm leading-5 font-medium whitespace-nowrap text-blue-500 hover:underline"
            >
              Forgot password
            </Link>
          </div>
          <FormAlert id={alertId} message={formError} />
        </div>
        <ModalActions>
          <Button type="submit" variant="brand" size="xl" disabled={pending}>
            {pending ? "Signing in…" : "Confirm"}
          </Button>
          <p className="text-center text-base leading-normal whitespace-nowrap text-[#6c6c6c]">
            Don’t have an account?{" "}
            <Link to="/signup" className="font-semibold text-blue-500 underline">
              Create One
            </Link>
          </p>
        </ModalActions>
      </form>
    </Modal>
  )
}
