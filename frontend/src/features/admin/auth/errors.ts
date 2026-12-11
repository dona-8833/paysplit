import { isApiError } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"

import { newPasswordSchema } from "./schemas"

/** Minutes, rounded up, for "Try again in <m> minutes". */
export const minutes = (seconds: number) => Math.max(1, Math.ceil(seconds / 60))

/** Seconds to wait from a 423 ADMIN_LOCKED (details.retry_after_seconds) or 429 (Retry-After). */
export function waitSeconds(error: unknown) {
  if (!isApiError(error)) return 0
  const fromDetails = Number(error.details?.retry_after_seconds)
  if (Number.isFinite(fromDetails) && fromDetails > 0) return fromDetails
  return error.retryAfter ?? 0
}

/** Sign-in and MFA failures in the console's words. */
export function adminAuthMessage(error: unknown) {
  if (!isApiError(error)) return errorMessage(error)
  switch (error.code) {
    case "INVALID_CREDENTIALS":
      return "Email or password is incorrect."
    case "ADMIN_LOCKED":
      return `Too many attempts. Try again in ${minutes(waitSeconds(error))} minutes.`
    case "ADMIN_IP_NOT_ALLOWED":
      return "Admin access isn't allowed from this network."
    case "INVALID_CODE":
      return "That code didn't work. Check your authenticator app and try again."
  }
  if (error.status === 429) {
    const wait = waitSeconds(error)
    return wait ? `Too many attempts. Wait ${wait} seconds and try again.` : "Too many attempts. Wait a moment and try again."
  }
  return errorMessage(error)
}

/** Client-side check of a new password pair; field errors or null. */
export function checkPasswordPair(value: { new_password: string; confirm_password: string }) {
  const result = newPasswordSchema.safeParse(value)
  if (result.success) return null
  const errors: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = String(issue.path[0])
    errors[key] ??= issue.message
  }
  return errors as Partial<Record<"new_password" | "confirm_password", string>>
}

/** Server 422 field errors, as sent. */
export function serverFields(error: unknown) {
  return isApiError(error) && error.status === 422 && error.fields ? error.fields : null
}
