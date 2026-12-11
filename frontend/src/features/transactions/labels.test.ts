import { describe, expect, it } from "vitest"

import { statusPresentation } from "./labels"

describe("statusPresentation (FR-27/28: no misleading statuses)", () => {
  it("never shows a retrying or uncertain transfer as red or Failed", () => {
    for (const subject of ["transaction", "allocation", "execution"] as const) {
      for (const [status, uncertain] of [["retrying", false], ["failed", true], ["pending", true]] as const) {
        const shown = statusPresentation(status, uncertain, subject)
        expect(shown.tone).not.toBe("danger")
        expect(shown.label).not.toMatch(/fail/i)
        expect(shown.waitingOnBank).toBe(true)
      }
    }
  })

  it("shows pending and processing allocations as waiting for the bank", () => {
    expect(statusPresentation("pending", false, "allocation").label).toBe("Waiting for the bank")
    expect(statusPresentation("processing", false, "allocation").label).toBe("Waiting for the bank")
  })

  it("keeps green for successful only, and shows unknown statuses neutrally", () => {
    expect(statusPresentation("successful").tone).toBe("success")
    expect(statusPresentation("pending").tone).toBe("pending")
    expect(statusPresentation("in_review")).toEqual({ tone: "neutral", label: "In review", waitingOnBank: false })
    expect(statusPresentation("failed").label).toBe("Failed")
  })
})
