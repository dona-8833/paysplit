import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { ALLOWED, makeOnboarding } from "@/test/fixtures/onboarding"
import { makeSalaryAccount } from "@/test/fixtures/salary-account"
import { jsonResponse, renderRoute, serveApi } from "@/test/render"

import { PaySalaryCard } from "./PaySalaryCard"

const ok = (body: unknown, status = 200) => jsonResponse(status, body)
const me = (isDemo: boolean) =>
  ok({ id: "u1", first_name: "Test", last_name: "User", email: "test@gmail.com", created_at: "2026-01-01T00:00:00Z", is_demo: isDemo })
const onboarding = ok(makeOnboarding({ capabilities: { request_salary_account: ALLOWED, view_salary_account: ALLOWED } }))

beforeEach(() => setAccessToken("jwt"))
afterEach(() => clearAccessToken())

describe("Pay salary (demo account)", () => {
  it("pays a test salary into the salary account", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "GET /auth/me": me(true),
      "GET /me/onboarding": onboarding,
      "GET /salary-account": ok(makeSalaryAccount({ status: "active" })),
      "POST /demo/pay-salary": ok({ payment_id: "p1", amount_minor: 500_000_00, split_execution_id: null }, 201),
    })
    renderRoute("/", <PaySalaryCard />)
    await user.type(await screen.findByLabelText("Amount (₦)"), "500,000")
    await user.click(screen.getByRole("button", { name: "Pay salary" }))
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/demo/pay-salary") && init?.method === "POST")
      expect(call && JSON.parse(String((call[1] as RequestInit).body))).toEqual({ amount_minor: 500_000_00 })
    })
  })

  it("is not shown to other accounts", async () => {
    serveApi({
      "GET /auth/me": me(false),
      "GET /me/onboarding": onboarding,
      "GET /salary-account": ok(makeSalaryAccount({ status: "active" })),
    })
    const { container } = renderRoute("/", <PaySalaryCard />)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(container).toBeEmptyDOMElement()
  })
})
