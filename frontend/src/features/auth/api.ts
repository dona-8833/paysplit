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
