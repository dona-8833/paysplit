import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { ALLOWED, makeOnboarding } from "@/test/fixtures/onboarding"
import { makeSalaryAccount } from "@/test/fixtures/salary-account"
import { jsonResponse, renderRoute, serveApi } from "@/test/render"

import { TestAccountBanner } from "./TestAccountBanner"

const ok = (body: unknown, status = 200) => jsonResponse(status, body)
const me = (isDemo: boolean) =>
  ok({ id: "u1", first_name: "Test", last_name: "User", email: "test@gmail.com", created_at: "2026-01-01T00:00:00Z", is_demo: isDemo })
const onboarding = ok(makeOnboarding({ capabilities: { request_salary_account: ALLOWED, view_salary_account: ALLOWED } }))

beforeEach(() => setAccessToken("jwt"))
afterEach(() => clearAccessToken())

describe("test account banner", () => {
  it("marks the test account and pays a test salary from a dialog", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "GET /auth/me": me(true),
      "GET /me/onboarding": onboarding,
      "GET /salary-account": ok(makeSalaryAccount({ status: "active" })),
      "POST /demo/pay-salary": ok({ payment_id: "p1", amount_minor: 500_000_00, split_execution_id: null }, 201),
    })
    renderRoute("/", <TestAccountBanner />)
    const banner = await screen.findByRole("region", { name: "Test account" })
    await user.click(await within(banner).findByRole("button", { name: "Pay salary" }))

    const dialog = await screen.findByRole("dialog")
    await user.type(within(dialog).getByLabelText("Amount (₦)"), "500,000")
    await user.click(within(dialog).getByRole("button", { name: "Pay salary" }))
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/demo/pay-salary") && init?.method === "POST")
      expect(call && JSON.parse(String((call[1] as RequestInit).body))).toEqual({ amount_minor: 500_000_00 })
    })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("asks for the salary account first, before it's open", async () => {
    serveApi({
      "GET /auth/me": me(true),
      "GET /me/onboarding": onboarding,
      "GET /salary-account": ok(makeSalaryAccount({ status: "pending" })),
    })
    renderRoute("/", <TestAccountBanner />)
    expect(await screen.findByText(/Open your salary account to pay yourself a salary/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Pay salary" })).toBeNull()
  })

  it("is not shown to real accounts", async () => {
    const fetchMock = serveApi({ "GET /auth/me": me(false), "GET /me/onboarding": onboarding })
    const { container } = renderRoute("/", <TestAccountBanner />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(container).toBeEmptyDOMElement()
    // A real account doesn't even load the salary account for it.
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/salary-account"))).toBe(false)
  })
})
