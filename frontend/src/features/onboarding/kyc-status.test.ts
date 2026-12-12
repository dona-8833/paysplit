import { describe, expect, it } from "vitest"

import { makeKycStatus } from "@/test/fixtures/kyc"

import { kycPollInterval } from "./hooks"
import { KYC_STATUS_BADGES, kycStatusAction, kycStatusMessage } from "./kyc-status"
import type { KycStatus } from "./types"

const ALL: KycStatus[] = [
  "not_started",
  "in_progress",
  "pending_review",
  "action_required",
  "approved",
  "rejected",
  "reverification_required",
]

describe("KYC status badges", () => {
  it("has a distinct label for each of the seven statuses", () => {
    const labels = ALL.map((status) => KYC_STATUS_BADGES[status].label)
    expect(labels).toEqual([
      "Not started",
      "In progress",
      "Pending review",
      "Action required",
      "Approved",
      "Rejected",
      "Re-verification required",
    ])
  })

  it("never shows pending review as success", () => {
    expect(KYC_STATUS_BADGES.pending_review.tone).not.toBe("success")
    expect(KYC_STATUS_BADGES.pending_review.icon).not.toBe(KYC_STATUS_BADGES.approved.icon)
  })
})

describe("next action button", () => {
  const withCode = (code: string, overrides = {}) =>
    makeKycStatus({ overall_status: "in_progress", method: "bvn", next_action: { code, message: null, step: "identity" }, ...overrides })

  it("reopens the session for continue and resume", () => {
    expect(kycStatusAction(withCode("CONTINUE_VERIFICATION"))).toEqual({
      kind: "link",
      label: "Continue verification",
      to: "/kyc/liveness?method=bvn",
    })
    expect(kycStatusAction(withCode("RESUME_VERIFICATION", { overall_status: "action_required" }))?.label).toBe(
      "Continue verification",
    )
  })

  it("starts a new verification, links to support, and waits for review without a button", () => {
    expect(kycStatusAction(withCode("START_NEW_VERIFICATION", { overall_status: "rejected" }))).toMatchObject({
      to: "/kyc/identity",
    })
    expect(kycStatusAction(withCode("CONTACT_SUPPORT", { overall_status: "rejected" }))).toMatchObject({
      kind: "external",
      href: expect.stringMatching(/^mailto:/),
    })
    expect(kycStatusAction(withCode("WAIT_FOR_REVIEW", { overall_status: "pending_review" }))).toBeNull()
  })

  it("offers support for a review only support can settle", () => {
    expect(kycStatusAction(withCode("CONTACT_SUPPORT", { overall_status: "pending_review" }))).toMatchObject({
      kind: "external",
      label: "Contact support",
    })
  })

  it("offers nothing once approved, whatever the code", () => {
    expect(kycStatusAction(withCode("START_VERIFICATION", { overall_status: "approved" }))).toBeNull()
  })

  it("prefers the server's message and falls back to ours", () => {
    expect(kycStatusMessage(withCode("WAIT_FOR_REVIEW", { next_action: { code: "WAIT_FOR_REVIEW", message: "Hang on", step: null } }))).toBe("Hang on")
    expect(kycStatusMessage(makeKycStatus({ overall_status: "approved", next_action: null }))).toBe("Your identity is verified.")
  })
})

describe("status polling", () => {
  it("polls every 5 s for 2 minutes, then every 60 s, and only while waiting", () => {
    expect(kycPollInterval("in_progress", 0, 30_000)).toBe(5_000)
    expect(kycPollInterval("pending_review", 0, 119_000)).toBe(5_000)
    expect(kycPollInterval("pending_review", 0, 121_000)).toBe(60_000)
    expect(kycPollInterval("approved", 0, 1_000)).toBe(false)
    expect(kycPollInterval("not_started", 0, 1_000)).toBe(false)
  })
})
