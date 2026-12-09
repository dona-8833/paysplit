import { useOutletContext } from "react-router"

import type { StepKey } from "./types"

export const COUNTRIES = [
  { name: "Nigeria", dialCode: "+234" },
  { name: "Ghana", dialCode: "+233" },
  { name: "Kenya", dialCode: "+254" },
  { name: "South Africa", dialCode: "+27" },
  { name: "United Kingdom", dialCode: "+44" },
  { name: "United States", dialCode: "+1" },
] as const

export type Region = "nigeria" | "international"
export type NigeriaMethod = "bvn" | "nin"
export type InternationalMethod = "passport" | "drivers-license"

export type KycData = {
  country: string
  dialCode: string
  phone: string
  region: Region
  nigeriaMethod: NigeriaMethod
  idNumber: string
  internationalMethod: InternationalMethod
  document: File | null
  selfie: string | null
}

export const INITIAL_KYC_DATA: KycData = {
  country: "Nigeria",
  dialCode: "+234",
  phone: "",
  region: "nigeria",
  nigeriaMethod: "bvn",
  idNumber: "",
  internationalMethod: "passport",
  document: null,
  selfie: null,
}

/** The three stages shown in the stepper, in order. */
export const KYC_STAGES = ["Profile Basics", "Identity Verification", "Biometrics Liveness"] as const

/** Server onboarding step behind each stage, in stage order. */
export const KYC_STAGE_KEYS = ["profile", "identity", "liveness"] as const satisfies readonly StepKey[]

/** Routed steps under /kyc, each mapped to the stage (and server step) it belongs to. */
export const KYC_STEPS = [
  { path: "profile", stage: 0, key: "profile" },
  { path: "identity", stage: 1, key: "identity" },
  { path: "identity/verify", stage: 1, key: "identity" },
  { path: "liveness", stage: 2, key: "liveness" },
] as const

export type KycContext = {
  data: KycData
  update: (patch: Partial<KycData>) => void
}

export function useKyc() {
  return useOutletContext<KycContext>()
}

export const NIGERIA_METHOD_LABELS: Record<NigeriaMethod, { short: string; long: string; hint: string }> = {
  bvn: {
    short: "BVN",
    long: "Bank Verification Number (BVN)",
    hint: "Dial *565*0# on your registered mobile number to check BVN.",
  },
  nin: {
    short: "NIN",
    long: "National ID (NIN)",
    hint: "Dial *346# on your registered mobile number to retrieve your NIN.",
  },
}

/** "08034567890" -> "********90" */
export function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, "")
  return digits.length >= 2 ? `********${digits.slice(-2)}` : null
}
