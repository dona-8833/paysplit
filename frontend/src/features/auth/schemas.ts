import { z } from "zod"

import type { OnboardingSummary } from "@/features/onboarding/types"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const OTP_LENGTH = 6

/** Loose email check used by the (not yet integrated) login form. */
export function isEmail(value: string) {
  return EMAIL_PATTERN.test(value.trim())
}

export const NAME_MAX_LENGTH = 50
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

export type PasswordRule = {
  id: "length" | "letter" | "number" | "not-email"
  /** Shown in the live checklist under the password field. */
  label: string
  /** Shown as the field error when this is the first rule that fails. */
  message: string
  test: (password: string, email: string) => boolean
}

/**
 * Password requirements (FR-01). The backend is the authority; these mirror its checks.
 * The backend trims surrounding spaces before checking, so the rules run on the trimmed value.
 */
export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    id: "length",
    label: `${PASSWORD_MIN_LENGTH}+ characters`,
    message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
    test: (password) => password.length >= PASSWORD_MIN_LENGTH,
  },
  {
    id: "letter",
    label: "At least one letter",
    message: "Password must contain at least one letter",
    test: (password) => /\p{L}/u.test(password),
  },
  {
    id: "number",
    label: "At least one number",
    message: "Password must contain at least one number",
    test: (password) => /\p{Nd}/u.test(password),
  },
  {
    id: "not-email",
    label: "Not the same as your email",
    message: "Password must not be the same as your email",
    test: (password, email) =>
      password.length > 0 && password.toLowerCase() !== email.trim().toLowerCase(),
  },
]

/** Live met/unmet state of every password rule, for the checklist. */
export function checkPasswordRules(password: string, email: string) {
  const trimmed = password.trim()
  return PASSWORD_RULES.map((rule) => ({ ...rule, met: rule.test(trimmed, email) }))
}

const nameField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter your ${label}`)
    .max(NAME_MAX_LENGTH, `${label[0].toUpperCase()}${label.slice(1)} must be ${NAME_MAX_LENGTH} characters or fewer`)

const OWN_PASSWORD_RULES = PASSWORD_RULES.filter((rule) => rule.id !== "not-email")
const NOT_EMAIL_RULE = PASSWORD_RULES.find((rule) => rule.id === "not-email")!

const passwordField = z
  .string()
  .trim()
  .min(1, "Enter a password")
  .max(PASSWORD_MAX_LENGTH, `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer`)
  .superRefine((password, context) => {
    const failed = OWN_PASSWORD_RULES.find((rule) => !rule.test(password, ""))
    if (failed) context.addIssue({ code: "custom", message: failed.message })
  })

type RegisterShape = {
  email: unknown
  password: unknown
  confirm_password: unknown
}

export const registerSchema = z
  .object({
    first_name: nameField("first name"),
    last_name: nameField("last name"),
    email: z.string().trim().min(1, "Enter your email address").pipe(z.email("Enter a valid email address")),
    password: passwordField,
    confirm_password: z.string().trim().min(1, "Confirm your password"),
  })
  .superRefine(
    (values, context) => {
      // Cross-field rules: run even while other fields are still invalid (see `when`).
      const { email, password, confirm_password: confirm } = values as unknown as RegisterShape
      if (typeof password !== "string" || typeof email !== "string") return
      const trimmed = password.trim()
      if (trimmed && OWN_PASSWORD_RULES.every((rule) => rule.test(trimmed, "")) && !NOT_EMAIL_RULE.test(trimmed, email)) {
        context.addIssue({ code: "custom", path: ["password"], message: NOT_EMAIL_RULE.message })
      }
      if (typeof confirm === "string" && confirm.trim() && confirm.trim() !== trimmed) {
        context.addIssue({ code: "custom", path: ["confirm_password"], message: "Passwords do not match" })
      }
    },
    { when: (payload) => typeof payload.value === "object" && payload.value !== null },
  )

export const verifyEmailSchema = z.object({
  email: z.string().trim().pipe(z.email()),
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
})

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Enter your email address").pipe(z.email("Enter a valid email address")),
  // No strength rules here: they apply when a password is set, not when it's checked.
  // Trimmed like registration does, so a stray space can't lock anyone out.
  password: z.string().trim().min(1, "Enter your password"),
})

export type LoginInput = z.input<typeof loginSchema>
export type LoginValues = z.output<typeof loginSchema>

/** Router state for /login: where to return after signing in. */
export type LoginState = { from?: string; email?: string }

export type RegisterInput = z.input<typeof registerSchema>
export type RegisterValues = z.output<typeof registerSchema>
export type VerifyEmailValues = z.output<typeof verifyEmailSchema>

/** Fields the register form owns; the backend's 422 `error.fields` keys match these names. */
export const REGISTER_FIELDS = ["first_name", "last_name", "email", "password", "confirm_password"] as const
export type RegisterField = (typeof REGISTER_FIELDS)[number]

export type UserOut = {
  id: string
  first_name: string
  last_name: string
  email: string
  email_verified: boolean
  kyc_status: string
  created_at: string
  /** Onboarding summary (FR-02); the full step list comes from GET /me/onboarding. */
  onboarding: OnboardingSummary
  /** The demo account (practice and demos): it can pay itself a test salary. */
  is_demo?: boolean
}

export type RegisterResponse = { email: string; verification: "sent" }

export type VerifyEmailResponse = {
  access_token: string
  token_type: "bearer"
  expires_in: number
  user: UserOut
}

export type ResendVerificationResponse = { verification: "sent" }

/**
 * Router state handed from sign-up to the verify step (kept out of the URL).
 * The names come back to the sign-up form when the user goes back to correct the email.
 */
export type VerifyEmailState = {
  email: string
  firstName?: string
  lastName?: string
}

/** Router state shown on the welcome screen after verification. */
export type WelcomeState = { firstName?: string }
