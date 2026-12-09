const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^\+?[\d\s-]{7,15}$/

export const OTP_LENGTH = 6

export function isEmail(value: string) {
  return EMAIL_PATTERN.test(value.trim())
}

export function isEmailOrPhone(value: string) {
  const trimmed = value.trim()
  return EMAIL_PATTERN.test(trimmed) || PHONE_PATTERN.test(trimmed)
}

/** Data handed from the sign-up step to verification and the welcome screen. */
export type SignupState = {
  firstName?: string
  contact?: string
}
