import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { isEmailOrPhone, type SignupState } from "../schemas"

type SignupErrors = { firstName?: string; lastName?: string; contact?: string }

export function SignupModal() {
  const navigate = useNavigate()
  const [errors, setErrors] = useState<SignupErrors>({})

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const firstName = String(data.get("firstName") ?? "").trim()
    const lastName = String(data.get("lastName") ?? "").trim()
    const contact = String(data.get("contact") ?? "").trim()
    const nextErrors: SignupErrors = {
      firstName: firstName ? undefined : "Enter your first name",
      lastName: lastName ? undefined : "Enter your last name",
      contact: isEmailOrPhone(contact) ? undefined : "Enter a valid email or phone number",
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return
    navigate("/verify-email", { state: { firstName, contact } satisfies SignupState })
  }

  return (
    <Modal onClose={() => navigate("/")}>
      <ModalHeader title="Create an account" description="Enter your email to create account" />
      <form noValidate onSubmit={handleSubmit} className="flex w-full flex-col items-center">
        <div className="flex w-full flex-col gap-4 px-6">
          <div className="flex w-full flex-col gap-4 sm:flex-row">
            <TextField
              label="First Name"
              name="firstName"
              autoComplete="given-name"
              placeholder="Enter first name"
              error={errors.firstName}
            />
            <TextField
              label="Last Name"
              name="lastName"
              autoComplete="family-name"
              placeholder="Enter last name"
              error={errors.lastName}
            />
          </div>
          <TextField
            label="Email or phone number"
            name="contact"
            autoComplete="email"
            placeholder="Enter your email/phone number"
            error={errors.contact}
          />
        </div>
        <ModalActions>
          <Button type="submit" variant="brand" size="xl">
            Confirm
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
