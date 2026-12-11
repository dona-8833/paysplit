import type { UserOut } from "@/features/auth/schemas"
import { withStepUp } from "@/features/auth/step-up/step-up"
import { api, type SessionPayload } from "@/lib/api-client"

import type {
  SecurityActivityPage,
  Closure,
  ClosureBody,
  ClosureResult,
  EmailChangeStarted,
  NotificationLogPage,
  NotificationPreferences,
  PasswordChange,
  PreferenceUpdate,
  ProfileOut,
  ProfilePatch,
  UnsubscribePreview,
  UnsubscribeResult,
} from "./types"

/** PATCH /me/profile. A phone change needs a step-up token (403 STEP_UP_REQUIRED without one). */
export function patchProfile(body: ProfilePatch, stepUpToken?: string) {
  return api.patch<ProfileOut>("/me/profile", body, withStepUp(stepUpToken))
}

/**
 * PUT /auth/password. Documented as 204 plus a fresh access token; a JSON body with
 * `access_token` is used when the server sends one (see useChangePassword).
 */
export function changePassword(body: PasswordChange) {
  return api.put<Partial<SessionPayload> | undefined>("/auth/password", body)
}

/** POST /me/email-change (step-up): sends a code to the new address. */
export function startEmailChange(newEmail: string, stepUpToken?: string) {
  return api.post<EmailChangeStarted>("/me/email-change", { new_email: newEmail }, withStepUp(stepUpToken))
}

export function confirmEmailChange(code: string) {
  return api.post<UserOut>("/me/email-change/confirm", { code })
}

export function cancelEmailChange() {
  return api.delete<void>("/me/email-change")
}

export function getNotificationPreferences() {
  return api.get<NotificationPreferences>("/me/notification-preferences")
}

export function updateNotificationPreferences(updates: PreferenceUpdate[]) {
  return api.put<NotificationPreferences>("/me/notification-preferences", { updates })
}

export const NOTIFICATIONS_PAGE_SIZE = 20

export function getNotificationLog(cursor: string | null) {
  const params = new URLSearchParams({ limit: String(NOTIFICATIONS_PAGE_SIZE) })
  if (cursor) params.set("cursor", cursor)
  return api.get<NotificationLogPage>(`/me/notifications?${params}`)
}

export const SECURITY_ACTIVITY_PAGE_SIZE = 20

/** GET /me/security-activity: sign-ins, password and email changes, step-ups, blocked attempts. */
export function getSecurityActivity(cursor: string | null) {
  const params = new URLSearchParams({ limit: String(SECURITY_ACTIVITY_PAGE_SIZE) })
  if (cursor) params.set("cursor", cursor)
  return api.get<SecurityActivityPage>(`/me/security-activity?${params}`)
}

const unsubscribePath = (token: string) => `/notifications/unsubscribe?${new URLSearchParams({ token })}`

export function previewUnsubscribe(token: string) {
  return api.get<UnsubscribePreview>(unsubscribePath(token))
}

export function confirmUnsubscribe(token: string) {
  return api.post<UnsubscribeResult>(unsubscribePath(token))
}

export function getClosure() {
  return api.get<Closure>("/me/closure")
}

/** POST /me/closure (step-up). One Idempotency-Key per attempt; a network retry resends the same one. */
export function requestClosure(body: ClosureBody, idempotencyKey: string, stepUpToken?: string) {
  return api.post<ClosureResult>("/me/closure", body, { ...withStepUp(stepUpToken), idempotencyKey })
}

/** DELETE /me/closure (step-up): withdraws a pending closure request. */
export function cancelClosure(stepUpToken?: string) {
  return api.delete<void>("/me/closure", withStepUp(stepUpToken))
}
