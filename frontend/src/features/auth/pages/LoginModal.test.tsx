import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { getAccessToken } from "@/lib/api-client"
import { apiErrorBody, jsonResponse, mockApi, renderRoute, sentBody } from "@/test/render"

import { safeReturnPath } from "./useLoginForm"
import { LoginModal } from "./LoginModal"

afterEach(() => {
  vi.unstubAllGlobals()
})

const user = {
  id: "8b6a2f8e-0000-4000-8000-000000000001",
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@example.com",
  email_verified: true,
  kyc_status: "not_started",
  created_at: "2026-12-09T10:00:00Z",
  onboarding: { next_step: "profile", is_complete: false },
}
const signedIn = { access_token: "jwt", token_type: "bearer", expires_in: 900, user }
const noSession: [number, unknown] = [401, apiErrorBody("INVALID_REFRESH_TOKEN", "Ended")]

async function fillAndSubmit(email = "ada@example.com", password = "analytical1") {
  await userEvent.type(screen.getByLabelText("Email"), email)
  await userEvent.type(screen.getByLabelText("Password"), password)
  await userEvent.click(screen.getByRole("button", { name: "Confirm" }))
}

describe("LoginModal", () => {
  it("signs in, keeps the token in memory and returns to the page that asked", async () => {
    const fetchMock = mockApi({ "/auth/refresh": noSession, "/auth/login": [200, signedIn] })
    renderRoute("/login", <LoginModal />, { pathname: "/login", state: { from: "/split-rules?type=paused" } })

    await fillAndSubmit(" Ada@Example.com ", "analytical1")

    const location = await screen.findByTestId("location")
    expect(location).toHaveAttribute("data-pathname", "/split-rules")
    expect(getAccessToken()).toBe("jwt")
    const loginCall = fetchMock.mock.calls.findIndex(([url]) => String(url).endsWith("/auth/login"))
    expect(sentBody(fetchMock, loginCall)).toEqual({ email: "ada@example.com", password: "analytical1" })
  })

  it("validates before calling the server", async () => {
    const fetchMock = mockApi({ "/auth/refresh": noSession })
    renderRoute("/login", <LoginModal />)

    await userEvent.click(screen.getByRole("button", { name: "Confirm" }))

    expect(await screen.findByText("Enter your email address")).toBeInTheDocument()
    expect(screen.getByText("Enter your password")).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/auth/login"))).toBe(false)
  })

  it("shows one message for a wrong email or password and clears the password", async () => {
    mockApi({
      "/auth/refresh": noSession,
      "/auth/login": [401, apiErrorBody("INVALID_CREDENTIALS", "The email or password is incorrect.")],
    })
    renderRoute("/login", <LoginModal />)

    await fillAndSubmit()

    expect(await screen.findByRole("alert")).toHaveTextContent("The email or password is incorrect.")
    expect(screen.getByLabelText("Password")).toHaveValue("")
    expect(screen.getByLabelText("Password")).toHaveFocus()
  })

  it("explains a closed account (403 ACCOUNT_CLOSED)", async () => {
    mockApi({
      "/auth/refresh": noSession,
      "/auth/login": [403, apiErrorBody("ACCOUNT_CLOSED", "")],
    })
    renderRoute("/login", <LoginModal />)

    await fillAndSubmit()

    expect(await screen.findByRole("alert")).toHaveTextContent("This account is closed. Contact support if you need help.")
    expect(screen.getByLabelText("Password")).toHaveValue("")
  })

  it("sends unverified accounts a fresh code and opens the verify step", async () => {
    const fetchMock = mockApi({
      "/auth/refresh": noSession,
      "/auth/login": [403, apiErrorBody("EMAIL_NOT_VERIFIED", "Verify your email to sign in.")],
      "/auth/verify-email/resend": [202, { verification: "sent" }],
    })
    renderRoute("/login", <LoginModal />)

    await fillAndSubmit()

    const location = await screen.findByTestId("location")
    expect(location).toHaveAttribute("data-pathname", "/verify-email")
    expect(JSON.parse(location.textContent ?? "{}")).toEqual({ email: "ada@example.com" })
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/verify-email/resend"))).toBe(true)
  })

  it("explains rate limiting with the wait time", async () => {
    mockApi({
      "/auth/refresh": noSession,
      "/auth/login": () =>
        jsonResponse(429, apiErrorBody("RATE_LIMITED", "Too many requests."), { "Retry-After": "120" }),
    })
    renderRoute("/login", <LoginModal />)

    await fillAndSubmit()

    expect(await screen.findByRole("alert")).toHaveTextContent("Try again in 120 seconds.")
  })

  it("skips the form when the refresh cookie still holds a session", async () => {
    mockApi({ "/auth/refresh": [200, signedIn] })
    renderRoute("/login", <LoginModal />)

    expect(await screen.findByTestId("location")).toHaveAttribute("data-pathname", "/dashboard")
  })

  it("only returns to paths inside the app", () => {
    expect(safeReturnPath("/wallet")).toBe("/wallet")
    expect(safeReturnPath("//evil.example")).toBe("/dashboard")
    expect(safeReturnPath("https://evil.example")).toBe("/dashboard")
    expect(safeReturnPath(undefined)).toBe("/dashboard")
  })
})
