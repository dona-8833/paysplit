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
  "users_kyc_recheck",
  "self_manage",
  "demo_manage",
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
  last_sign_in_at: string | null
  password_changed_at: string | null
  created_at?: string
  session: { idle_timeout_seconds: number; absolute_expires_at: string }
}

export type AdminSession = { access_token: string; expires_in: number; admin: AdminMe }
export type TokenPair = { access_token: string; expires_in: number }
export type ResetCheck = { valid: boolean; email_masked: string }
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


/** Admin passwords have no strength rules: one must be given, and both entries must match. */
export const newPasswordSchema = z
  .object({
    new_password: z.string().min(1, "Enter a new password"),
    confirm_password: z.string().min(1, "Confirm your new password"),
  })
  .refine((values) => values.new_password === values.confirm_password, {
    path: ["confirm_password"],
    message: "The passwords don't match",
  })
export type NewPasswordValues = z.infer<typeof newPasswordSchema>

