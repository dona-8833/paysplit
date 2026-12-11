import { ACTION_RESTRICTED, isApiError, NETWORK_ERROR } from "./api-client"

/** Shared wording for failures that aren't about the user's input (FR-26). */

export const GENERIC_ERROR = "Something went wrong. Please try again."
export const FORBIDDEN_MESSAGE = "You can't do that from this account."
export const NOT_FOUND_MESSAGE = "We couldn't find that. It may have been removed, or it isn't on your account."

/** 403 codes with their own wording or flow elsewhere (restrictions, step-up, sign-in states). */
const EXPLAINED_403 = new Set([
  ACTION_RESTRICTED,
  "STEP_UP_REQUIRED",
  "EMAIL_NOT_VERIFIED",
  "ACCOUNT_CLOSED",
  "ACCOUNT_DISABLED",
])

export function isNotFound(error: unknown) {
  return isApiError(error) && error.status === 404
}

/**
 * What to tell the user. Server failures get one generic line (the reference goes beside it), and
 * admin-only or unexpected 403s one generic refusal: neither reveals how the server is built.
 */
export function errorMessage(error: unknown) {
  if (!isApiError(error)) return GENERIC_ERROR
  if (error.code === NETWORK_ERROR) return error.message
  if (error.status >= 500) return GENERIC_ERROR
  if (error.status === 403 && !EXPLAINED_403.has(error.code)) return FORBIDDEN_MESSAGE
  return error.message || GENERIC_ERROR
}

/** "Reference: <request id>" for a server failure, so support can find it; null otherwise. */
export function errorReference(error: unknown) {
  if (!isApiError(error) || error.status < 500 || !error.requestId) return null
  return `Reference: ${error.requestId}`
}
