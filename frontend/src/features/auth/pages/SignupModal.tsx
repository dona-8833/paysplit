import { useId } from "react"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"

import { FormAlert } from "../components/FormAlert"
import { PasswordChecklist } from "../components/PasswordChecklist"
import { useSignupForm } from "./useSignupForm"

export function SignupModal() {
  const navigate = useNavigate()
  const rulesId = useId()
  const { form, onSubmit, formError, pending, passwordRules } = useSignupForm()
  const {
    register,
    formState: { errors },
  } = form

  return (
    <Modal onClose={() => navigate("/")}>
      <ModalHeader title="Create an account" description="Enter your details to create your account" />
      <form noValidate onSubmit={onSubmit} aria-busy={pending} className="flex w-full flex-col items-center">
        <div className="flex w-full flex-col gap-4 px-6">
          <div className="flex w-full flex-col gap-4 sm:flex-row">
            <TextField
              label="First Name"
              autoComplete="given-name"
              placeholder="Enter first name"
              error={errors.first_name?.message}
              {...register("first_name")}
            />
            <TextField
              label="Last Name"
              autoComplete="family-name"
              placeholder="Enter last name"
              error={errors.last_name?.message}
              {...register("last_name")}
            />
          </div>
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="Enter your email"
            error={errors.email?.message}
            {...register("email")}
          />
          <div className="flex w-full flex-col gap-2">
            <TextField
              label="Password"
              autoComplete="new-password"
              placeholder="Create a password"
              revealable
              aria-describedby={rulesId}
              error={errors.password?.message}
              {...register("password")}
            />
            <PasswordChecklist id={rulesId} rules={passwordRules} />
          </div>
          <TextField
            label="Confirm Password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            revealable
            error={errors.confirm_password?.message}
            {...register("confirm_password")}
          />
          <FormAlert message={formError} />
        </div>
        <ModalActions>
          <Button type="submit" variant="brand" size="xl" disabled={pending}>
            {pending ? "Creating account…" : "Confirm"}
          </Button>
          <p className="w-full text-center text-base leading-normal text-[#6c6c6c]">
            Already have an account?{"  "}
            <Link to="/login" className="font-semibold text-blue-500 underline">
              Sign in
            </Link>
          </p>
        </ModalActions>
      </form>
    </Modal>
  )
}
