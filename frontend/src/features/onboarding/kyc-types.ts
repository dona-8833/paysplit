/**
 * Types for the profile, country and identity verification API (FR-03, FR-04, FR-05).
 * Mirrors backend app/modules/users/schemas.py, app/modules/kyc/schemas.py and app/api/v1/meta.py.
 */
import type { KycStatus } from "./types"

/** GET /meta/countries item. */
export type Country = {
  /** ISO 3166-1 alpha-2, e.g. "NG". */
  country_code: string
  name: string
  /** E.g. "+234". */
  dial_code: string
}

/** GET and PUT /me/profile. */
export type ProfileOut = {
  first_name: string
  last_name: string
  email: string
  country_code: string | null
  phone_e164: string | null
  phone_masked: string | null
  profile_complete: boolean
}

/** PUT /me/profile body. `phone` may be national or E.164; the server normalises it. */
export type ProfileUpdate = { country_code: string; phone: string }

/** "bvn" and "nin" today; other countries may add more. */
export type KycMethodKey = "bvn" | "nin" | (string & {})

export type KycMethod = { key: KycMethodKey; label: string; description: string }

/** GET /kyc/config. */
export type KycConfig = {
  /** In the contract; the backend doesn't send it yet. */
  country_code?: string | null
  liveness_required: boolean
  methods: KycMethod[]
}

export type KycNextActionCode =
  | "START_VERIFICATION"
  | "CONTINUE_VERIFICATION"
  | "RESUME_VERIFICATION"
  | "WAIT_FOR_REVIEW"
  | "START_NEW_VERIFICATION"
  | "CONTACT_SUPPORT"
  | (string & {})

export type KycNextAction = { code: KycNextActionCode; message: string | null; step: string | null }

/** Status of one part of a verification (identity or liveness); the server may add values. */
export type KycPartStatus = KycStatus | (string & {})

/** GET /kyc/status and POST /kyc/sessions/{id}/sync. */
export type KycStatusOut = {
  overall_status: KycStatus
  identity_status: KycPartStatus
  liveness_status: KycPartStatus
  method: KycMethodKey | null
  /** Already masked by the server, e.g. "*******4821". */
  id_masked: string | null
  next_action: KycNextAction | null
  reason: string | null
  can_start_new: boolean
  updated_at: string | null
}

/** POST /kyc/sessions reply (201). */
export type KycSession = { verification_id: string; session_url: string }
