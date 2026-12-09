import { isApiError, NETWORK_ERROR } from "@/lib/api-client"

export const INVALID_CODE_MESSAGE =
  "That code is invalid or has expired. Check the latest email or request a new code."

const GENERIC_MESSAGE = "Something went wrong. Please try again."

/** "Try again in N seconds" text for a 429, or null when the error is not rate limiting. */
export function rateLimitMessage(error: unknown) {
  if (!isApiError(error) || error.status !== 429) return null
  const seconds = error.retryAfter
  if (!seconds) return "Too many attempts. Please wait a moment and try again."
  return `Too many attempts. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`
}

/** A form-level message for an error that is not tied to one field. */
export function describeError(error: unknown) {
  const rateLimited = rateLimitMessage(error)
  if (rateLimited) return rateLimited
  if (isApiError(error)) {
    if (error.code === NETWORK_ERROR) return error.message
    if (error.status >= 500) return "PaySplit is having trouble right now. Please try again shortly."
    return error.message || GENERIC_MESSAGE
  }
  return GENERIC_MESSAGE
}
