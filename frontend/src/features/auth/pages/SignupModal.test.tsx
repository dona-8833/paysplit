import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { apiErrorBody, jsonResponse, mockFetch, renderRoute, sentBody } from "@/test/render"

import { SignupModal } from "./SignupModal"

afterEach(() => {
  vi.unstubAllGlobals()
})

async function fillForm(user: ReturnType<typeof userEvent.setup>, overrides: Partial<Record<string, string>> = {}) {
  const values = {
    "First Name": "Ada",
    "Last Name": "Lovelace",
    Email: "ada@example.com",
    Password: "analytical1",
    "Confirm Password": "analytical1",
    ...overrides,
  }
  for (const [label, value] of Object.entries(values)) {
    if (value) await user.type(screen.getByLabelText(label, { exact: true }), value)
  }
}

describe("SignupModal", () => {
  it("shows each password requirement with its live state", async () => {
    const user = userEvent.setup()
    renderRoute("/signup", <SignupModal />)

    const rules = screen.getByRole("list", { name: "Password requirements" })
    expect(rules).toHaveTextContent("10 to 128 characters (not met)")

    await user.type(screen.getByLabelText("Password", { exact: true }), "abc")
    expect(rules).toHaveTextContent("At least one letter (met)")
    expect(rules).toHaveTextContent("At least one number (not met)")
  })

  it("shows field errors and focuses the first invalid field", async () => {
    const user = userEvent.setup()
    const fetchMock = mockFetch()
    renderRoute("/signup", <SignupModal />)

    await user.click(screen.getByRole("button", { name: "Confirm" }))

    const firstName = screen.getByLabelText("First Name")
    expect(await screen.findByText("Enter your first name")).toBeInTheDocument()
    expect(screen.getByText("Enter your last name")).toBeInTheDocument()
    expect(screen.getByText("Enter your email address")).toBeInTheDocument()
    expect(screen.getByText("Enter a password")).toBeInTheDocument()
    expect(screen.getByText("Confirm your password")).toBeInTheDocument()
    expect(firstName).toHaveAttribute("aria-invalid", "true")
    expect(firstName).toHaveFocus()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("registers and opens the verify step with the email in router state, not the URL", async () => {
    const user = userEvent.setup()
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse(202, { email: "ada@example.com", verification: "sent" }))
    renderRoute("/signup", <SignupModal />)

    await fillForm(user)
    await user.click(screen.getByRole("button", { name: "Confirm" }))

    const location = await screen.findByTestId("location")
    expect(location).toHaveAttribute("data-pathname", "/verify-email")
    expect(JSON.parse(location.textContent ?? "{}")).toEqual({
      email: "ada@example.com",
      firstName: "Ada",
      lastName: "Lovelace",
    })
    expect(sentBody(fetchMock)).toEqual({
      first_name: "Ada",
      last_name: "Lovelace",
      email: "ada@example.com",
      password: "analytical1",
      confirm_password: "analytical1",
    })
  })

  it("maps a 422 onto the matching fields", async () => {
    const user = userEvent.setup()
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        422,
        apiErrorBody("VALIDATION_ERROR", "Request validation failed.", {
          email: "value is not a valid email address",
        }),
      ),
    )
    renderRoute("/signup", <SignupModal />)

    await fillForm(user)
    await user.click(screen.getByRole("button", { name: "Confirm" }))

    expect(await screen.findByText("value is not a valid email address")).toBeInTheDocument()
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true")
    await waitFor(() => expect(screen.getByLabelText("Email")).toHaveFocus())
  })

  it("shows how long to wait when rate limited", async () => {
    const user = userEvent.setup()
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(429, apiErrorBody("RATE_LIMITED", "Too many requests."), { "Retry-After": "30" }),
    )
    renderRoute("/signup", <SignupModal />)

    await fillForm(user)
    await user.click(screen.getByRole("button", { name: "Confirm" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Try again in 30 seconds")
  })
})
