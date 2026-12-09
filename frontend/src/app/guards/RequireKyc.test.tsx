import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { mockApi, renderRoute } from "@/test/render"

import { RequireKyc } from "./RequireKyc"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

function renderGuarded() {
  setAccessToken("jwt")
  return renderRoute(
    "/salary-account",
    <RequireKyc action="view_salary_account">
      <p>Account details</p>
    </RequireKyc>,
  )
}

describe("RequireKyc", () => {
  it("explains how to unlock a restricted page instead of showing it", async () => {
    mockApi({ "/me/onboarding": [200, makeOnboarding()] })
    renderGuarded()

    expect(await screen.findByRole("heading", { name: "Not available yet" })).toBeInTheDocument()
    expect(screen.getByText("Verify your identity to see your salary account.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "How to unlock" })).toHaveAttribute("href", "/kyc/identity")
    expect(screen.queryByText("Account details")).not.toBeInTheDocument()
  })

  it("shows the page when the server allows it", async () => {
    const allowed = { allowed: true, reason_code: null, message: null, unlock_step: null }
    mockApi({ "/me/onboarding": [200, makeOnboarding({ capabilities: { view_salary_account: allowed } })] })
    renderGuarded()

    expect(await screen.findByText("Account details")).toBeInTheDocument()
  })
})
