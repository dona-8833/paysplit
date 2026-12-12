import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { BANKS, makeBeneficiaryDetail, makeWalletDetail } from "@/test/fixtures/destinations"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { makeSchedule } from "@/test/fixtures/salary-account"
import { makeRuleDetail } from "@/test/fixtures/split-rules"
import { jsonResponse, mockApi, renderRoute, renderRoutes, serveApi } from "@/test/render"

import { SetupWizard } from "./SetupWizard"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

function stubResizeObserver() {
  // The wallet step's checkbox measures itself.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
}

const ok = (body: unknown, status = 200) => jsonResponse(status, body)

describe("setup wizard income step (FR-08 salary_date)", () => {
  it("saves the payday, employer and monthly salary before moving on", async () => {
    setAccessToken("jwt")
    // The wallet step's checkbox measures itself.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    const fetchMock = mockApi({
      "/me/onboarding": [200, makeOnboarding()],
      "/me/salary-schedule": [200, makeSchedule({ expected_salary_day: 25 })],
    })
    renderRoute("/setup", <SetupWizard />)
    const user = userEvent.setup()

    expect(await screen.findByText("If a month is shorter, we'll use its last day.")).toBeInTheDocument()
    await user.type(screen.getByLabelText("Employer"), "Talent Nation")
    await user.type(screen.getByLabelText("Monthly Salary Amount"), "850000")
    await user.selectOptions(screen.getByLabelText("Expected Payday Day of Month"), "25")
    await user.click(screen.getByRole("button", { name: "Next" }))

    expect(await screen.findByText("Create First Wallet")).toBeInTheDocument()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!
    expect(String(put[0])).toContain("/me/salary-schedule")
    expect(JSON.parse(String(put[1]?.body))).toEqual({
      expected_salary_day: 25,
      employer_name: "Talent Nation",
      monthly_salary_minor: 85_000_000,
    })
  })
})

describe("setup wizard saves the wallet, recipient and rule", () => {
  it("creates each record, activates the rule, and doesn't duplicate on Go Back", async () => {
    setAccessToken("jwt")
    stubResizeObserver()
    const fetchMock = serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /banks": ok(BANKS),
      "POST /beneficiaries/resolve": ok({ account_name: "Ada Obi", lookup_token: "lookup-1", expires_at: "2026-12-12T10:00:00Z" }),
      "POST /wallets": ok(makeWalletDetail({ id: "w9", name: "School fees" }), 201),
      "POST /beneficiaries": ok(makeBeneficiaryDetail({ id: "b9" }), 201),
      "POST /split-rules": ok(makeRuleDetail({ id: "r9", status: "draft" }), 201),
      "POST /split-rules/r9/activate": ok(makeRuleDetail({ id: "r9" })),
    })
    const bodyOf = (method: string, suffix: string) =>
      fetchMock.mock.calls
        .filter(([url, init]) => (init?.method ?? "GET") === method && new URL(String(url)).pathname.endsWith(suffix))
        .map(([, init]) => JSON.parse(String(init?.body ?? "null")))
    renderRoutes(
      [
        { path: "/setup", element: <SetupWizard /> },
        { path: "/dashboard", element: <p>Dashboard</p> },
      ],
      "/setup",
    )
    const user = userEvent.setup()

    await user.click(await screen.findByRole("button", { name: "Skip" }))
    await user.type(screen.getByLabelText("Wallet Name *"), "School fees")
    await user.selectOptions(screen.getByLabelText("Select Category"), "education")
    await user.type(screen.getByLabelText("Budget Target Amount (₦)"), "150000")
    await user.click(screen.getByRole("button", { name: "Next" }))

    expect(await screen.findByText("Create First Recipient/\u200BBeneficiary")).toBeInTheDocument()
    expect(bodyOf("POST", "/wallets")).toEqual([{ name: "School fees", category: "education", target_amount_minor: 15_000_000 }])

    // Back and forward again without changes: the wallet isn't created twice.
    await user.click(screen.getByRole("button", { name: "Go Back" }))
    await user.click(await screen.findByRole("button", { name: "Next" }))
    expect(await screen.findByText("Create First Recipient/\u200BBeneficiary")).toBeInTheDocument()
    expect(bodyOf("POST", "/wallets")).toHaveLength(1)

    await user.selectOptions(await screen.findByLabelText("Bank Name *"), "044")
    await user.type(screen.getByLabelText("Account Number (10 Digits)"), "0123456789")
    expect(await screen.findByText("Ada Obi")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Create Split Rule" }))

    expect(await screen.findByText("Create First Split Rule")).toBeInTheDocument()
    expect(bodyOf("POST", "/beneficiaries")).toEqual([
      {
        name: "Ada Obi",
        category: "family",
        narration: null,
        bank_code: "044",
        account_number: "0123456789",
        lookup_token: "lookup-1",
      },
    ])

    await user.type(screen.getByLabelText("Rule Name *"), "School fees")
    await user.click(screen.getByRole("radio", { name: /Percentage/ }))
    await user.type(screen.getByLabelText("Percentage of salary"), "20")
    await user.click(screen.getByRole("button", { name: "Complete Setup & Launch Dashboard" }))

    expect(await screen.findByText("Dashboard")).toBeInTheDocument()
    expect(bodyOf("POST", "/split-rules")).toEqual([
      { name: "School fees", destination_type: "wallet", destination_id: "w9", method: "percentage", value: 2000, priority: 10 },
    ])
    expect(bodyOf("POST", "/split-rules/r9/activate")).toEqual([{ confirm: true }])
    // A long typed flow: allow for a loaded test runner.
  }, 20_000)
})
