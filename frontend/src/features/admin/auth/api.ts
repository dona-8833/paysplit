import { adminApi, withAdminStepUp } from "../lib/admin-api-client"
import type {
  ActivityPage,
  AdminMe,
  AdminSession,
  ResetCheck,
  StepUpGrant,
  TokenPair,
} from "./schemas"

/**
 * /admin/auth and /admin/me. Calls that send or return secrets (passwords and step-up tokens) are
 * made straight from component handlers with local state, never through
 * useMutation or useQuery, so none of them lands in the query or mutation cache.
 */

export const signIn = (email: string, password: string) => adminApi.post<AdminSession>("/admin/auth/sign-in", { email, password })

export const signOut = () => adminApi.post<void>("/admin/auth/sign-out")

export const forgotPassword = (email: string) => adminApi.post<void>("/admin/auth/forgot-password", { email })

export const checkResetToken = (token: string) => adminApi.post<ResetCheck>("/admin/auth/reset-password/check", { token })

export const resetPassword = (body: { token: string; new_password: string; confirm_password: string }) =>
  adminApi.post<void>("/admin/auth/reset-password", body)

export const acceptInvite = (body: { token: string; new_password: string; confirm_password: string }) =>
  adminApi.post<void>("/admin/auth/invite/accept", body)

export const requestStepUp = (password: string) => adminApi.post<StepUpGrant>("/admin/auth/step-up", { password })

export const getAdminMe = () => adminApi.get<AdminMe>("/admin/me")

export const updateAdminMe = (body: { first_name?: string; last_name?: string; phone?: string }, stepUpToken?: string) =>
  adminApi.patch<AdminMe>("/admin/me", body, withAdminStepUp(stepUpToken))

export const changeAdminPassword = (body: { current_password: string; new_password: string; confirm_password: string }) =>
  adminApi.put<TokenPair>("/admin/me/password", body)

export function getAdminActivity(cursor: string | null, limit = 20) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (cursor) params.set("cursor", cursor)
  return adminApi.get<ActivityPage>(`/admin/me/activity?${params}`)
}
