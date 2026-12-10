import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { jsonResponse, mockFetch, renderRoutes } from "@/test/render"

import { RequireAuth } from "./RequireAuth"
import { RequireVerifiedEmail } from "./RequireVerifiedEmail"

const me = {
  id: "8b6a2f8e-0000-4000-8000-000000000001",
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@example.com",
  kyc_status: "not_started",
  created_at: "2026-12-09T10:00:00Z",
}

function renderGuarded() {
  return renderRoutes(
    [
      {
        element: (
          <RequireAuth>
            <RequireVerifiedEmail />
          </RequireAuth>
        ),
        children: [{ path: "/kyc/profile", element: <p>Profile setup</p> }],
      },
    ],
    "/kyc/profile",
  )
}

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

describe("onboarding guards", () => {
  it("sends signed-out visitors to log in once the server confirms there's no session", async () => {
    const fetchMock = mockFetch().mockResolvedValueOnce(
      jsonResponse(401, { error: { code: "INVALID_REFRESH_TOKEN", message: "Ended", fields: null } }),
    )
    renderGuarded()

    // No blocking "checking" screen: the page renders while the session is checked in the background.
    expect(screen.getByText("Profile setup")).toBeInTheDocument()
    const location = await screen.findByTestId("location")
    expect(location).toHaveAttribute("data-pathname", "/login")
    expect(JSON.parse(location.textContent ?? "{}")).toEqual({ from: "/kyc/profile" })
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/auth\/refresh$/)
  })

  it("restores the session from the refresh cookie after a reload", async () => {
    mockFetch()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          access_token: "restored",
          token_type: "bearer",
          expires_in: 900,
          user: { ...me, email_verified: true },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { ...me, email_verified: true }))
    renderGuarded()

    expect(await screen.findByText("Profile setup")).toBeInTheDocument()
  })

  it("sends unverified users to the verify-email step for their address", async () => {
    setAccessToken("jwt")
    mockFetch().mockResolvedValueOnce(jsonResponse(200, { ...me, email_verified: false }))
    renderGuarded()

    const location = await screen.findByTestId("location")
    expect(location).toHaveAttribute("data-pathname", "/verify-email")
    expect(JSON.parse(location.textContent ?? "{}")).toMatchObject({ email: "ada@example.com" })
  })

  it("lets verified users into profile setup", async () => {
    setAccessToken("jwt")
    mockFetch().mockResolvedValueOnce(jsonResponse(200, { ...me, email_verified: true }))
    renderGuarded()

    expect(await screen.findByText("Profile setup")).toBeInTheDocument()
  })
})
