import { z } from "zod"

/** Shapes for /admin/auth and /admin/me (FR-29, FR-33). */

export const PERMISSIONS = [
  "overview_read",
  "users_read",
  "salary_payments_read",
  "destinations_read",
  "rules_read",
  "executions_read",
  "payins_read",
  "payins_create",
  "payins_manage",
  "self_manage",
] as const

export type Permission = (typeof PERMISSIONS)[number]

export type AdminMe = {
  id: string
  email: string
  first_name: string
  last_name: string
  phone_e164: string | null
  phone_masked: string | null
  role: "admin" | "support"
  role_label: string
  permissions: Permission[]
  mfa_enabled: boolean
  recovery_codes_remaining: number
  last_sign_in_at: string | null
  password_changed_at: string | null
  /** Optional in the payload some backends send; shown as "on since" when present. */
  mfa_enabled_at?: string | null
  session: { idle_timeout_seconds: number; absolute_expires_at: string }
}

export type SignInNext = "mfa_verify" | "mfa_enrol"
export type SignInResult = { next: SignInNext; mfa_token: string; expires_in: number }
export type EnrolStart = { otpauth_uri: string; secret_base32: string; issuer: string; account_label: string }
export type AdminSession = { access_token: string; expires_in: number; admin: AdminMe }
export type EnrolConfirm = AdminSession & { recovery_codes: string[] }
export type TokenPair = { access_token: string; expires_in: number }
export type ResetCheck = { valid: boolean; email_masked: string; requires: "totp" }
export type StepUpGrant = { step_up_token: string; expires_in: number }

export type ActivityItem = {
  id: string
  action: string
  label: string
  outcome: "success" | "failed" | "denied" | (string & {})
  at: string
  ip_masked: string | null
  device: string | null
}
export type ActivityPage = { items: ActivityItem[]; next_cursor: string | null }

// ---- Forms ----------------------------------------------------------------------------------

export const signInSchema = z.object({
  email: z.string().trim().min(1, "Enter your email").email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
})
export type SignInValues = z.infer<typeof signInSchema>

export const forgotSchema = z.object({
  email: z.string().trim().min(1, "Enter your email").email("Enter a valid email address"),
})

/** Recovery codes look like "abcd-1234". */
export const RECOVERY_CODE = /^[a-z0-9]{4}-[a-z0-9]{4}$/i

/** The client checks only what the checklist shows; the server decides the rest (common, email). */
export function passwordRules(password: string) {
  return [
    { id: "length", label: "12 or more characters", met: password.length >= 12 && password.length <= 128 },
    { id: "letter", label: "A letter", met: /[A-Za-z]/.test(password) },
    { id: "number", label: "A number", met: /\d/.test(password) },
  ]
}

export const newPasswordSchema = z
  .object({
    new_password: z
      .string()
      .min(12, "Use at least 12 characters")
      .max(128, "Use 128 characters or fewer")
      .regex(/[A-Za-z]/, "Include a letter")
      .regex(/\d/, "Include a number"),
    confirm_password: z.string().min(1, "Confirm your new password"),
  })
  .refine((values) => values.new_password === values.confirm_password, {
    path: ["confirm_password"],
    message: "The passwords don't match",
  })
export type NewPasswordValues = z.infer<typeof newPasswordSchema>

/** 6 digits from an authenticator app. */
export const totpSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app")
