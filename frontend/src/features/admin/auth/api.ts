import { adminApi, withAdminStepUp } from "../lib/admin-api-client"
import type {
  ActivityPage,
  AdminMe,
  AdminSession,
  EnrolConfirm,
  EnrolStart,
  ResetCheck,
  SignInResult,
  StepUpGrant,
  TokenPair,
} from "./schemas"

/**
 * /admin/auth and /admin/me. Calls that send or return secrets (passwords, codes, MFA and step-up
 * tokens, recovery codes) are made straight from component handlers with local state, never through
 * useMutation or useQuery, so none of them lands in the query or mutation cache.
 */

export const signIn = (email: string, password: string) => adminApi.post<SignInResult>("/admin/auth/sign-in", { email, password })

export const startEnrolment = (mfaToken: string) => adminApi.post<EnrolStart>("/admin/auth/mfa/enrol/start", { mfa_token: mfaToken })

export const confirmEnrolment = (mfaToken: string, code: string) =>
  adminApi.post<EnrolConfirm>("/admin/auth/mfa/enrol/confirm", { mfa_token: mfaToken, code })

export const verifyMfa = (mfaToken: string, secret: { code: string } | { recovery_code: string }) =>
  adminApi.post<AdminSession>("/admin/auth/mfa/verify", { mfa_token: mfaToken, ...secret })

export const signOut = () => adminApi.post<void>("/admin/auth/sign-out")

export const forgotPassword = (email: string) => adminApi.post<void>("/admin/auth/forgot-password", { email })

export const checkResetToken = (token: string) => adminApi.post<ResetCheck>("/admin/auth/reset-password/check", { token })

export const resetPassword = (body: {
  token: string
  new_password: string
  confirm_password: string
  code?: string
  recovery_code?: string
}) => adminApi.post<void>("/admin/auth/reset-password", body)

export const acceptInvite = (body: { token: string; new_password: string; confirm_password: string }) =>
  adminApi.post<{ next: "mfa_enrol"; mfa_token: string; expires_in?: number }>("/admin/auth/invite/accept", body)

export const requestStepUp = (password: string, code: string) => adminApi.post<StepUpGrant>("/admin/auth/step-up", { password, code })

export const getAdminMe = () => adminApi.get<AdminMe>("/admin/me")

export const updateAdminMe = (body: { first_name?: string; last_name?: string; phone?: string }, stepUpToken?: string) =>
  adminApi.patch<AdminMe>("/admin/me", body, withAdminStepUp(stepUpToken))

export const changeAdminPassword = (body: { current_password: string; new_password: string; confirm_password: string; code: string }) =>
  adminApi.put<TokenPair>("/admin/me/password", body)

export const createRecoveryCodes = (stepUpToken?: string) =>
  adminApi.post<{ recovery_codes: string[] }>("/admin/me/recovery-codes", undefined, withAdminStepUp(stepUpToken))

export function getAdminActivity(cursor: string | null, limit = 20) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (cursor) params.set("cursor", cursor)
  return adminApi.get<ActivityPage>(`/admin/me/activity?${params}`)
}
