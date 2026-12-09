import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, getAccessToken } from "@/lib/api-client"
import { resetProfile } from "@/lib/profile"
import { apiErrorBody, jsonResponse, mockFetch, renderRoute, sentBody } from "@/test/render"

import { authMeKey } from "../hooks"
import { INVALID_CODE_MESSAGE } from "../errors"
import { VerifyEmailModal } from "./VerifyEmailModal"

const signup = { email: "ada@example.com", firstName: "Ada", lastName: "Lovelace" }

const user = {
  id: "8b6a2f8e-0000-4000-8000-000000000001",
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@example.com",
  email_verified: true,
  kyc_status: "not_started",
  created_at: "2026-12-09T10:00:00Z",
}

/** The countdown re-arms one timer per second after each render, so advance a second at a time. */
async function advanceSeconds(seconds: number) {
  for (let elapsed = 0; elapsed < seconds; elapsed += 1) {
    await act(() => vi.advanceTimersByTimeAsync(1000))
  }
}

function renderVerify() {
  return renderRoute("/verify-email", <VerifyEmailModal />, { pathname: "/verify-email", state: signup })
}

afterEach(() => {
  clearAccessToken()
  resetProfile()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("VerifyEmailModal", () => {
  it("shows where the code went and links back to correct the email", () => {
    renderVerify()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Wrong email? Change it" })).toHaveAttribute("href", "/signup")
  })

  it("sends people without a pending sign-up back to sign up", () => {
    renderRoute("/verify-email", <VerifyEmailModal />)
    expect(screen.getByTestId("location")).toHaveAttribute("data-pathname", "/signup")
  })

  it("auto-submits six digits, stores the token in memory and continues to the welcome step", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { access_token: "jwt", token_type: "bearer", expires_in: 900, user }),
    )
    const { queryClient } = renderVerify()

    await userEvent.setup().type(screen.getByLabelText("Digit 1 of 6"), "123456")

    const location = await screen.findByTestId("location")
    expect(location).toHaveAttribute("data-pathname", "/welcome")
    expect(JSON.parse(location.textContent ?? "{}")).toEqual({ firstName: "Ada" })
    expect(sentBody(fetchMock)).toEqual({ email: "ada@example.com", code: "123456" })
    expect(getAccessToken()).toBe("jwt")
    expect(queryClient.getQueryData(authMeKey)).toEqual(user)
  })

  it("clears the code and explains an invalid or expired code", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, apiErrorBody("INVALID_OR_EXPIRED_CODE", "Invalid or expired code.")),
    )
    renderVerify()

    await userEvent.setup().type(screen.getByLabelText("Digit 1 of 6"), "999999")

    expect(await screen.findByText(INVALID_CODE_MESSAGE)).toBeInTheDocument()
    const first = screen.getByLabelText("Digit 1 of 6")
    expect(first).toHaveValue("")
    expect(first).toHaveAttribute("aria-invalid", "true")
    await waitFor(() => expect(first).toHaveFocus())
  })

  it("counts down before offering a resend, then restarts the countdown after resending", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse(202, { verification: "sent" }))
    renderVerify()

    expect(screen.getByText("1:00")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Click to resend" })).not.toBeInTheDocument()

    await advanceSeconds(60)
    const resend = await screen.findByRole("button", { name: "Click to resend" })
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(resend)

    expect(await screen.findByText("We sent a new code to ada@example.com.")).toBeInTheDocument()
    expect(screen.getByText("1:00")).toBeInTheDocument()
    expect(sentBody(fetchMock)).toEqual({ email: "ada@example.com" })
  })

  it("waits the Retry-After time when resending is rate limited", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(429, apiErrorBody("RATE_LIMITED", "Too many requests."), { "Retry-After": "90" }),
    )
    renderVerify()

    await advanceSeconds(60)
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(await screen.findByRole("button", { name: "Click to resend" }))

    expect(await screen.findByText("1:30")).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Try again in 90 seconds")
  })
})
