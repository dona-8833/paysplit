import { useState, type FormEvent } from "react"
import { Check } from "lucide-react"
import { Checkbox } from "radix-ui"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { isEmail } from "../schemas"

export function LoginModal() {
  const navigate = useNavigate()
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const email = String(data.get("email") ?? "")
    const password = String(data.get("password") ?? "")
    const nextErrors = {
      email: isEmail(email) ? undefined : "Enter a valid email address",
      password: password ? undefined : "Enter your password",
    }
    setErrors(nextErrors)
    if (nextErrors.email || nextErrors.password) return
    navigate("/dashboard")
  }

  return (
    <Modal onClose={() => navigate("/")}>
      <ModalHeader title="Welcome back!" description="Please enter your details, to log in to your account" />
      <form noValidate onSubmit={handleSubmit} className="flex w-full flex-col items-center">
        <div className="flex w-full flex-col gap-5 px-6">
          <div className="flex w-full flex-col gap-4">
            <TextField
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="Enter your email"
              error={errors.email}
            />
            <TextField
              label="Password"
              name="password"
              autoComplete="current-password"
              placeholder="******"
              revealable
              error={errors.password}
            />
          </div>
          <div className="flex w-full items-center">
            <label className="flex flex-1 items-start gap-2">
              <span className="flex items-center justify-center pt-0.5">
                <Checkbox.Root
                  name="remember"
                  className="flex size-4 items-center justify-center rounded-[4px] border border-ink-300 bg-[#fff] focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none data-[state=checked]:border-blue-500 data-[state=checked]:bg-blue-500"
                >
                  <Checkbox.Indicator>
                    <Check className="size-3 text-[#fff]" strokeWidth={3} />
                  </Checkbox.Indicator>
                </Checkbox.Root>
              </span>
              <span className="text-sm leading-5 font-medium text-ink-700">Remember for 30 days</span>
            </label>
            <button type="button" className="text-sm leading-5 font-medium whitespace-nowrap text-blue-500 hover:underline">
              Forgot password
            </button>
          </div>
        </div>
        <ModalActions>
          <Button type="submit" variant="brand" size="xl">
            Confirm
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
