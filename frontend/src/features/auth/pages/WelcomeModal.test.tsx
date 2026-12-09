import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { mockApi, renderRoute } from "@/test/render"

import { WelcomeModal } from "./WelcomeModal"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

const me = {
  id: "8b6a2f8e-0000-4000-8000-000000000001",
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@example.com",
  email_verified: true,
  kyc_status: "not_started",
  created_at: "2026-12-09T10:00:00Z",
}

describe("WelcomeModal", () => {
  it("continues setup at the server's next step, or goes to the dashboard", async () => {
    setAccessToken("jwt")
    mockApi({ "/auth/me": [200, { ...me, onboarding: { next_step: "profile", is_complete: false } }] })
    renderRoute("/welcome", <WelcomeModal />)

    await vi.waitFor(() =>
      expect(screen.getByRole("link", { name: "Continue setup" })).toHaveAttribute("href", "/kyc/profile"),
    )
    expect(screen.getByRole("link", { name: "Go to Dashboard" })).toHaveAttribute("href", "/dashboard")
  })
})
