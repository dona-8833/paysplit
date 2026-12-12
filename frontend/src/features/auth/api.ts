import { api } from "@/lib/api-client"

import type {
  LoginValues,
  RegisterResponse,
  RegisterValues,
  ResendVerificationResponse,
  UserOut,
  VerifyEmailResponse,
  VerifyEmailValues,
} from "./schemas"

/** POST /auth/register: 202 even when the email already exists. */
export function register(values: RegisterValues) {
  return api.post<RegisterResponse>("/auth/register", values)
}

/** POST /auth/verify-email: returns an access token and sets the HttpOnly refresh cookie. */
export function verifyEmail(values: VerifyEmailValues) {
  return api.post<VerifyEmailResponse>("/auth/verify-email", values)
}

/** POST /auth/verify-email/resend */
export function resendVerification(email: string) {
  return api.post<ResendVerificationResponse>("/auth/verify-email/resend", { email })
}

/** GET /auth/me (needs the in-memory access token). */
export function getMe() {
  return api.get<UserOut>("/auth/me")
}

/** POST /auth/login: same reply as verify-email (access token + user) and sets the refresh cookie. */
export function login(values: LoginValues) {
  return api.post<VerifyEmailResponse>("/auth/login", values)
}

/** POST /auth/logout: ends this device's session and clears the refresh cookie (204). */
export function logout() {
  return api.post<void>("/auth/logout")
}

/** POST /auth/forgot-password: always 202, whether or not the email has an account. */
export function forgotPassword(email: string) {
  return api.post<void>("/auth/forgot-password", { email })
}

/** POST /auth/reset-password/check: whether a reset link still works, and who it's for. */
export function checkResetToken(token: string) {
  return api.post<{ valid: boolean; email_masked: string }>("/auth/reset-password/check", { token })
}

/** POST /auth/reset-password (204): sets the new password; every device is signed out. */
export function resetPassword(values: { token: string; new_password: string; confirm_password: string }) {
  return api.post<void>("/auth/reset-password", values)
}
