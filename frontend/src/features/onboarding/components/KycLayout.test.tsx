import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeOnboarding, withStep } from "@/test/fixtures/onboarding"
import { mockApi, renderRoutes } from "@/test/render"

import type { Onboarding } from "../types"
import { KycIndexRedirect, KycLayout } from "./KycLayout"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

function renderKyc(onboarding: Onboarding, path: string) {
  setAccessToken("jwt")
  mockApi({ "/me/onboarding": [200, onboarding] })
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
    renderKyc(makeOnboarding(), "/kyc/liveness")
    expect(await screen.findByRole("heading", { name: "Liveness check is locked" })).toBeInTheDocument()
    expect(screen.getByText("Verify your identity first to unlock this step.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Go to Identity verification" })).toHaveAttribute("href", "/kyc/identity")
    expect(screen.queryByText("Liveness form")).not.toBeInTheDocument()
  })

  it("waits on steps under review", async () => {
    const onboarding = withStep(makeOnboarding({ kyc_status: "pending_review" }), "identity", {
      status: "pending_review",
      blocking_reason: "KYC_PENDING_REVIEW",
    })
    renderKyc(onboarding, "/kyc/identity")
    expect(await screen.findByRole("heading", { name: "Identity verification: in review" })).toBeInTheDocument()
    expect(screen.getByText("Your verification is being reviewed. We'll email you when it's done.")).toBeInTheDocument()
    expect(screen.queryByText("Identity form")).not.toBeInTheDocument()
  })

  it("marks each stage with its server status in the stepper", async () => {
    renderKyc(makeOnboarding(), "/kyc/identity")
    const stepper = await screen.findByRole("list", { name: "KYC progress" })
    expect(stepper).toHaveTextContent("Profile Basics (Done)")
    expect(stepper).toHaveTextContent("Identity Verification (Not started)")
    expect(stepper).toHaveTextContent("Biometrics Liveness (Locked)")
  })
})
