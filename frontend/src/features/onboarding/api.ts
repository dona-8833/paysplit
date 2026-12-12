import { api } from "@/lib/api-client"

import type { Country, KycConfig, KycSession, KycStatusOut, ProfileOut, ProfileUpdate } from "./kyc-types"
import type { Onboarding } from "./types"

/** GET /me/onboarding: step statuses, next step and what the user may do. */
export function getOnboarding() {
  return api.get<Onboarding>("/me/onboarding")
}

/** GET /meta/countries: the countries PaySplit verifies in. */
export function getCountries() {
  return api.get<Country[]>("/meta/countries")
}

export function getProfile() {
  return api.get<ProfileOut>("/me/profile")
}

export function updateProfile(body: ProfileUpdate) {
  return api.put<ProfileOut>("/me/profile", body)
}

export function getKycConfig() {
  return api.get<KycConfig>("/kyc/config")
}

export function getKycStatus() {
  return api.get<KycStatusOut>("/kyc/status")
}

/**
 * POST /kyc/sessions. `idempotencyKey` is one per attempt: a retry of the same attempt sends the
 * same key so the server can return the session it already made.
 */
export function startKycSession(method: string, idempotencyKey: string, idNumber?: string) {
  const body = idNumber ? { method, id_number: idNumber } : { method }
  return api.post<KycSession>("/kyc/sessions", body, { headers: { "Idempotency-Key": idempotencyKey } })
}

/** Asks the server to fetch the provider's latest decision. Call when the user is back from Didit. */
export function syncKycSession(verificationId: string) {
  return api.post<KycStatusOut>(`/kyc/sessions/${encodeURIComponent(verificationId)}/sync`)
}

/** "Check again": the provider's latest decision on the newest verification (e.g. while in review). */
export function refreshKycStatus() {
  return api.post<KycStatusOut>("/kyc/status/refresh")
}
