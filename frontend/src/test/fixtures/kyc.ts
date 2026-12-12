import type { Country, KycConfig, KycStatusOut, ProfileOut } from "@/features/onboarding/kyc-types"

export const COUNTRIES: Country[] = [
  { country_code: "NG", name: "Nigeria", dial_code: "+234" },
  { country_code: "GH", name: "Ghana", dial_code: "+233" },
  { country_code: "GB", name: "United Kingdom", dial_code: "+44" },
]

const INTERNATIONAL: KycConfig["methods"] = [
  { key: "passport", label: "Passport", description: "Scan the photo page of your passport.", region: "international" },
  {
    key: "drivers_license",
    label: "Driver's License",
    description: "Scan the front and back of your driver's licence.",
    region: "international",
  },
]

/** Nigeria: Nigeria Identity (BVN, NIN) and International ID. */
export const NIGERIA_CONFIG: KycConfig = {
  liveness_required: true,
  methods: [
    { key: "bvn", label: "Bank Verification Number (BVN)", description: "Verify with your 11-digit BVN.", region: "nigeria" },
    { key: "nin", label: "National ID (NIN)", description: "Verify with your 11-digit NIN.", region: "nigeria" },
    ...INTERNATIONAL,
  ],
}

/** Every other country: International ID only. */
export const INTERNATIONAL_CONFIG: KycConfig = { liveness_required: true, methods: INTERNATIONAL }

/** An older server: one Didit document-scan method, no regions. */
export const DOCUMENT_CONFIG: KycConfig = {
  liveness_required: true,
  methods: [
    {
      key: "document",
      label: "Government ID",
      description: "Scan your national ID card, international passport or driver's licence.",
    },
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
