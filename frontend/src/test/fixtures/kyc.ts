import type { Country, KycConfig, KycStatusOut, ProfileOut } from "@/features/onboarding/kyc-types"

export const COUNTRIES: Country[] = [{ country_code: "NG", name: "Nigeria", dial_code: "+234" }]

export const NIGERIA_CONFIG: KycConfig = {
  liveness_required: true,
  methods: [
    { key: "bvn", label: "Bank Verification Number", description: "Verify your identity with BVN." },
    { key: "nin", label: "National Identification Number", description: "Verify your identity with NIN." },
  ],
}

export function makeProfile(overrides: Partial<ProfileOut> = {}): ProfileOut {
  return {
    first_name: "Ada",
    last_name: "Obi",
    email: "ada@example.com",
    country_code: null,
    phone_e164: null,
    phone_masked: null,
    profile_complete: false,
    ...overrides,
  }
}

export function makeKycStatus(overrides: Partial<KycStatusOut> = {}): KycStatusOut {
  return {
    overall_status: "not_started",
    identity_status: "not_started",
    liveness_status: "not_started",
    method: null,
    id_masked: null,
    next_action: { code: "START_VERIFICATION", message: "Start identity verification.", step: "identity" },
    reason: null,
    can_start_new: true,
    updated_at: null,
    ...overrides,
  }
}
