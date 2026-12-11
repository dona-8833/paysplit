import { describe, expect, it } from "vitest"

import { ApiError } from "./api-client"
import { describeRestriction } from "./restrictions"

const error = (code: string, message: string, details: Record<string, unknown> | null) =>
  new ApiError({ status: 403, code, message, details })

describe("describeRestriction (FR-06)", () => {
  it("links ACTION_RESTRICTED to the step that unlocks it", () => {
    expect(
      describeRestriction(
        error("ACTION_RESTRICTED", "Verify your identity to activate split rules.", {
          action: "activate_split_rule",
          reason_code: "KYC_NOT_STARTED",
          unlock_step: "identity",
        }),
      ),
    ).toEqual({
      code: "ACTION_RESTRICTED",
      message: "Verify your identity to activate split rules.",
      next: { kind: "unlock", to: "/kyc/identity", label: "How to unlock" },
    })
  })

  it("points ACCOUNT_CLOSING at the closure request (FR-25)", () => {
    expect(
      describeRestriction(
        error("ACTION_RESTRICTED", "", { action: "beneficiary_transfer", reason_code: "ACCOUNT_CLOSING", unlock_step: null }),
      ),
    ).toEqual({
      code: "ACTION_RESTRICTED",
      message: "Your account is being closed, so money can't move out.",
      next: { kind: "unlock", to: "/settings/close-account", label: "View closure request" },
    })
  })

  it("builds the message from the action and step when the server sends none", () => {
    const restriction = describeRestriction({
      code: "ACTION_RESTRICTED",
      message: null,
      details: { action: "run_split_now", reason_code: "SALARY_ACCOUNT_PENDING", unlock_step: "salary_account" },
    })
    expect(restriction?.message).toBe("Set up your salary account to run a split now.")
    expect(restriction?.next).toEqual({ kind: "unlock", to: "/salary-account", label: "How to unlock" })
  })

  it("explains limits, funds and step-up", () => {
    expect(
      describeRestriction(
        error("LIMIT_EXCEEDED", "This amount exceeds your transaction limit.", {
          limit_minor: 5_000_000,
          used_minor: 0,
          resets_at: "2026-12-11T00:00:00Z",
        }),
      )?.next,
    ).toEqual({ kind: "limit_resets", resetsAt: "2026-12-11T00:00:00Z" })
    expect(describeRestriction(error("INSUFFICIENT_FUNDS", "", { available_minor: 125_000 }))).toEqual({
      code: "INSUFFICIENT_FUNDS",
      message: "There isn't enough money available for this.",
      next: { kind: "available", availableMinor: 125_000 },
    })
    expect(describeRestriction(error("AUTHORISATION_REQUIRED", "", null))?.next).toEqual({ kind: "confirm_identity" })
  })

  it("leaves other errors to the caller", () => {
    expect(describeRestriction(error("VALIDATION_ERROR", "Bad", null))).toBeNull()
    expect(describeRestriction(new Error("boom"))).toBeNull()
  })
})
