import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeKycStatus } from "@/test/fixtures/kyc"
import { makeOnboarding, withStep } from "@/test/fixtures/onboarding"
import { mockApi, renderRoutes } from "@/test/render"

import type { Onboarding } from "../types"
import { KycIndexRedirect, KycLayout } from "./KycLayout"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

function renderKyc(onboarding: Onboarding, path: string, kycStatus = makeKycStatus()) {
  setAccessToken("jwt")
  mockApi({ "/me/onboarding": [200, onboarding], "/kyc/status": [200, kycStatus] })
  return renderRoutes(
    [
      {
        path: "/kyc",
        element: <KycLayout />,
        children: [
          { index: true, element: <KycIndexRedirect /> },
          { path: "profile", element: <p>Profile form</p> },
          { path: "identity", element: <p>Identity form</p> },
          { path: "liveness", element: <p>Liveness form</p> },
        ],
      },
    ],
    path,
  )
}

describe("KYC wizard resumes from server progress", () => {
  it("lands on the first step the user can still act on", async () => {
    const { router } = renderKyc(makeOnboarding(), "/kyc")
    expect(await screen.findByText("Identity form")).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/kyc/identity")
  })

  it("shows completed steps for review instead of resubmitting them", async () => {
    renderKyc(makeOnboarding(), "/kyc/profile")
    expect(await screen.findByRole("heading", { name: "Profile basics: done" })).toBeInTheDocument()
    expect(screen.queryByText("Profile form")).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/kyc/identity")
  })

  it("keeps locked steps closed and says what unlocks them", async () => {
    const onboarding = withStep(withStep(makeOnboarding(), "profile", { status: "not_started" }), "identity", {
      status: "locked",
    })
    renderKyc(onboarding, "/kyc/identity")
    expect(await screen.findByRole("heading", { name: "Identity verification is locked" })).toBeInTheDocument()
    expect(screen.getByText("Complete your profile first to unlock this step.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Go to Profile basics" })).toHaveAttribute("href", "/kyc/profile")
    expect(screen.queryByText("Identity form")).not.toBeInTheDocument()
  })

  it("opens the Didit screen with the identity step, whatever the server says about liveness", async () => {
    renderKyc(makeOnboarding(), "/kyc/liveness")
    expect(await screen.findByText("Liveness form")).toBeInTheDocument()
  })

  it("waits on steps under review", async () => {
    const onboarding = withStep(makeOnboarding({ kyc_status: "pending_review" }), "identity", {
      status: "pending_review",
      blocking_reason: "KYC_PENDING_REVIEW",
    })
    const status = makeKycStatus({
      overall_status: "pending_review",
      next_action: { code: "WAIT_FOR_REVIEW", message: "We're reviewing your documents.", step: "identity" },
    })
    renderKyc(onboarding, "/kyc/identity", status)
    expect(await screen.findByText("Pending review")).toBeInTheDocument()
    expect(screen.getByText("We're reviewing your documents.")).toBeInTheDocument()
    // Waiting for review offers no button, and the form stays closed.
    expect(screen.queryByRole("link", { name: /verification/i })).not.toBeInTheDocument()
    expect(screen.queryByText("Identity form")).not.toBeInTheDocument()
  })

  it("marks each stage with its server status in the stepper", async () => {
    renderKyc(makeOnboarding(), "/kyc/identity")
    const stepper = await screen.findByRole("list", { name: "KYC progress" })
    expect(stepper).toHaveTextContent("Profile Basics (Done)")
    expect(stepper).toHaveTextContent("Identity Verification (Not started)")
    expect(stepper).toHaveTextContent("Biometrics Liveness (Locked)")
  })

  it("closes every KYC page once the identity is approved", async () => {
    const approved = makeKycStatus({ overall_status: "approved", method: "bvn", next_action: null })
    for (const path of ["/kyc", "/kyc/profile", "/kyc/identity", "/kyc/liveness?method=bvn"]) {
      const { router, unmount } = renderKyc(makeOnboarding({ kyc_status: "approved" }), path, approved)
      expect(await screen.findByTestId("location")).toHaveAttribute("data-pathname", "/dashboard")
      expect(router.state.location.pathname).toBe("/dashboard")
      unmount()
    }
  })

  it("lets a rejected verification be taken again", async () => {
    const onboarding = makeOnboarding({ kyc_status: "rejected" })
    const rejected = makeKycStatus({
      overall_status: "rejected",
      next_action: { code: "START_NEW_VERIFICATION", message: null, step: "identity" },
    })
    renderKyc(onboarding, "/kyc/identity", rejected)
    expect(await screen.findByText("Identity form")).toBeInTheDocument()
  })
})
