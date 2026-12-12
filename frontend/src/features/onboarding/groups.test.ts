import { describe, expect, it } from "vitest"

import { makeOnboarding, withStep } from "@/test/fixtures/onboarding"

import { groupProgress, onboardingGroups } from "./groups"
import type { Onboarding, StepKey, StepStatus } from "./types"

function withStatuses(statuses: Partial<Record<StepKey, StepStatus>>): Onboarding {
  return Object.entries(statuses).reduce(
    (onboarding, [key, status]) => withStep(onboarding, key as StepKey, { status }),
    makeOnboarding(),
  )
}

const statusOf = (onboarding: Onboarding) => onboardingGroups(onboarding).map((group) => group.status)

describe("onboarding groups", () => {
  it("rounds progress up as in the design: 1 of 3 is 34%", () => {
    expect(groupProgress(makeOnboarding())).toEqual({ done: 1, total: 3, percent: 34 })
    const kycDone = withStatuses({ identity: "complete", liveness: "complete" })
    expect(groupProgress(kycDone).percent).toBe(67)
  })

  it("is only done when every server step in it is done", () => {
    const almost = withStatuses({ identity: "complete", liveness: "not_started" })
    expect(statusOf(almost)).toEqual(["complete", "actionable", "actionable"])
  })

  it("waits on review, and says which step unlocks a locked stage", () => {
    const review = withStatuses({ identity: "pending_review", liveness: "locked" })
    expect(statusOf(review)[1]).toBe("pending_review")

    const blocked = withStatuses({ salary_date: "locked" })
    const setup = onboardingGroups(blocked)[2]
    expect(setup.status).toBe("locked")
    expect(setup.status === "locked" && setup.unlockedBy?.key).toBe("identity")
  })

  it("marks a stage started once any of its steps has moved", () => {
    const [, kyc] = onboardingGroups(makeOnboarding())
    expect(kyc.status === "actionable" && kyc.started).toBe(true)
    const fresh = onboardingGroups(withStatuses({ profile: "not_started" }))[1]
    expect(fresh.status === "actionable" && fresh.started).toBe(false)
  })

  it("marks Complete KYC done once the identity is approved, like Signup Account", () => {
    const approved = withStep(withStatuses({ identity: "complete", liveness: "in_progress" }), "identity", {
      status: "complete",
    })
    const groups = onboardingGroups({ ...approved, kyc_status: "approved" })
    expect(groups.map((group) => group.status).slice(0, 2)).toEqual(["complete", "complete"])
    expect(groupProgress({ ...approved, kyc_status: "approved" }).percent).toBe(67)
  })
})
