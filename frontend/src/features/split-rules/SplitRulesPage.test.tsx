import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router"
import { screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { ALLOWED, makeOnboarding } from "@/test/fixtures/onboarding"
import { makeSchedule } from "@/test/fixtures/salary-account"
import { makeBeneficiary, makeWallet } from "@/test/fixtures/destinations"
import { jsonResponse, mockApi, renderRoute, serveApi, withQueryClient } from "@/test/render"

import { SplitRulesPage } from "./SplitRulesPage"
import { resetRules, toggleRulePaused } from "./store"

const render = (url = "/split-rules") =>
  renderToStaticMarkup(withQueryClient(createElement(MemoryRouter, { initialEntries: [url] }, createElement(SplitRulesPage))))

afterEach(resetRules)

describe("split rules page", () => {
  it("summarises the allocation and lists rules with their destinations", () => {
    const markup = render()
    expect(markup).toContain("₦850,000")
    expect(markup).toContain("72% of Salary")
    expect(markup).toContain("₦237,500 unallocated")
    expect(markup).toContain("Showing 7 of 7 activity entries")
  })

  it("leaves paused rules out of the allocation", () => {
    toggleRulePaused("rent-contribution")
    expect(render()).toContain("₦357,500 unallocated")
    expect(render("/split-rules?type=paused")).toContain("Showing 2 of 2 activity entries")
  })
})

describe("rule destinations from the API (FR-09/12)", () => {
  afterEach(() => {
    clearAccessToken()
    vi.unstubAllGlobals()
  })

  const destinations = (walletRule: Parameters<typeof makeWallet>[0] = {}) => ({
    "GET /me/onboarding": jsonResponse(200, makeOnboarding()),
    "GET /wallets": jsonResponse(200, [makeWallet({ id: "emergency-buffer", name: "Emergency Buffer", ...walletRule })]),
    "GET /beneficiaries": jsonResponse(200, [makeBeneficiary({ id: "funke-adebayo", name: "Funke Adebayo" })]),
  })

  it("names each rule's wallet or beneficiary", async () => {
    setAccessToken("jwt")
    serveApi(destinations())
    renderRoute("/split-rules", <SplitRulesPage />)
    expect(await screen.findByText("Funke Adebayo (Zenith Bank PLC)")).toBeInTheDocument()
    expect(screen.getByText("Emergency Buffer (wallet)")).toBeInTheDocument()
  })

  it("reconfigures the existing rule when creating one for a destination that has it", async () => {
    setAccessToken("jwt")
    serveApi(
      destinations({
        linked_rule: { id: "emergency-fund", name: "Emergency Fund", method: "percentage", value: 10, priority: 2, status: "active" },
      }),
    )
    renderRoute("/split-rules", <SplitRulesPage />, "/split-rules?create=wallet:emergency-buffer")
    expect(await screen.findByRole("heading", { name: "Edit Split Rule" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Create Split Rule" })).not.toBeInTheDocument()
  })
})

describe("rules that can't run yet (FR-06/FR-17)", () => {
  afterEach(() => {
    clearAccessToken()
    vi.unstubAllGlobals()
  })

  it("labels active rules as not running while splits are restricted, and shows the next split as an estimate", async () => {
    setAccessToken("jwt")
    mockApi({
      "/me/onboarding": [200, makeOnboarding()],
      "/me/salary-schedule": [200, makeSchedule({ next_expected_split_date: "2026-12-28" })],
    })
    renderRoute("/split-rules", <SplitRulesPage />)
    expect((await screen.findAllByText("Not running yet: identity not verified")).length).toBeGreaterThan(0)
    expect(await screen.findByText(/Next expected split:/)).toHaveTextContent(
      /Next expected split: .*\(estimate; splits start when your salary is confirmed\)/,
    )
  })

  it("drops the label once splits may run", async () => {
    setAccessToken("jwt")
    mockApi({ "/me/onboarding": [200, makeOnboarding({ capabilities: { execute_split: ALLOWED } })] })
    renderRoute("/split-rules", <SplitRulesPage />)
    await screen.findAllByRole("row")
    await waitFor(() => expect(screen.queryByText(/Not running yet/)).not.toBeInTheDocument())
  })
})
