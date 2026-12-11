import { isApiError } from "@/lib/api-client"
import { errorMessage, errorReference } from "@/lib/errors"

export const INVALID_CODE_MESSAGE =
  "That code is invalid or has expired. Check the latest email or request a new code."

/** "Try again in N seconds" text for a 429, or null when the error is not rate limiting. */
export function rateLimitMessage(error: unknown) {
  if (!isApiError(error) || error.status !== 429) return null
  const seconds = error.retryAfter
  if (!seconds) return "Too many attempts. Please wait a moment and try again."
  return `Too many attempts. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`
}

/** A form-level message for an error that is not tied to one field, with a reference for 5xx. */
export function describeError(error: unknown) {
  const rateLimited = rateLimitMessage(error)
  if (rateLimited) return rateLimited
  const reference = errorReference(error)
  return reference ? `${errorMessage(error)} ${reference}` : errorMessage(error)
}
