import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeWallet } from "@/test/fixtures/destinations"
import { ALLOWED, makeOnboarding } from "@/test/fixtures/onboarding"
import { makeSchedule } from "@/test/fixtures/salary-account"
import { makeRule, makeRuleDetail, makeRulesOverview, makeSplitsOverview } from "@/test/fixtures/split-rules"
import { jsonResponse, renderRoute, serveApi } from "@/test/render"

import { SplitRulesPage } from "./SplitRulesPage"

const ok = (body: unknown, status = 200) => jsonResponse(status, body)

const RULES = [
  makeRule(),
  makeRule({
    id: "r2",
    name: "Upkeep",
    destination: { type: "beneficiary", id: "b1", name: "Mum", category: "family", masked_account: "******4857", archived: false },
    method: "fixed",
    fixed_amount_minor: 5_000_000,
    percentage_bp: null,
    priority: 2,
    readiness: { can_execute: false, reasons: [{ code: "KYC", message: "identity not verified" }] },
  }),
  makeRule({ id: "r3", name: "Old plan", priority: 3, status: "paused", readiness: { can_execute: false, reasons: [] } }),
]

function api(overrides: Record<string, Response | Response[] | ((init: RequestInit | undefined, url: URL) => Response)> = {}) {
  return serveApi({
    "GET /me/onboarding": ok(makeOnboarding({ capabilities: { activate_split_rule: ALLOWED, run_split_now: ALLOWED } })),
    "GET /me/salary-schedule": ok(makeSchedule({ next_expected_split_date: "2026-12-28" })),
    "GET /split-rules": (_, url) => {
      const status = url.searchParams.get("status")
      return ok(status === "all" ? RULES : RULES.filter((rule) => rule.status === status))
    },
    "GET /split-rules/summary": ok(
      makeRulesOverview({ warnings: [{ code: "OVER", message: "Your active rules add up to 115% of your salary." }] }),
    ),
    "GET /splits/overview": ok(makeSplitsOverview()),
    "GET /wallets": ok([makeWallet()]),
    "GET /beneficiaries": ok([]),
    ...overrides,
  })
}

const callsTo = (fetchMock: ReturnType<typeof serveApi>, method: string, suffix: string) =>
  fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? "GET") === method && new URL(String(input)).pathname.endsWith(suffix),
  )

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

describe("split rules page (FR-17)", () => {
  it("lists rules in execution order with their values, status and readiness", async () => {
    api()
    renderRoute("/split-rules", <SplitRulesPage />)
    const trip = (await screen.findByRole("link", { name: "Trip savings" })).closest("[role=row]") as HTMLElement
    expect(within(trip).getByText("12.5%")).toBeInTheDocument()
    expect(within(trip).getByText("Active")).toBeInTheDocument()

    const upkeep = screen.getByRole("link", { name: "Upkeep" }).closest("[role=row]") as HTMLElement
    expect(within(upkeep).getByText("₦50,000.00")).toBeInTheDocument()
    expect(within(upkeep).getByText("Mum · ******4857")).toBeInTheDocument()
    expect(within(upkeep).getByText("Not running yet: identity not verified")).toBeInTheDocument()
    expect(within(upkeep).queryByText("Active")).not.toBeInTheDocument()

    const rows = screen.getAllByRole("row").slice(1)
    expect(rows.map((row) => within(row).getAllByRole("cell")[1].textContent)).toEqual(["1", "2", "3"])
    expect(screen.getByText("Your active rules add up to 115% of your salary.")).toBeInTheDocument()
    expect(await screen.findByText(/Next expected split:/)).toHaveTextContent(/\(estimate; splits start when your salary is confirmed\)/)
  })

  it("plans the allocation from the last salary with integer maths", async () => {
    api()
    renderRoute("/split-rules", <SplitRulesPage />)
    // Active rules: 12.5% of ₦850,000 and ₦50,000.
    expect(await screen.findByText("₦156,250.00")).toBeInTheDocument()
    expect(screen.getByText("₦693,750.00 unallocated")).toBeInTheDocument()
  })

  it("filters by status on the server", async () => {
    const fetchMock = api()
    renderRoute("/split-rules", <SplitRulesPage />, "/split-rules?type=paused")
    expect(await screen.findByRole("link", { name: "Old plan" })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Trip savings" })).not.toBeInTheDocument()
    expect(callsTo(fetchMock, "GET", "/split-rules").map(([input]) => new URL(String(input)).search)).toContain("?status=paused")
  })

  it("shows an empty state with Create rule", async () => {
    api({ "GET /split-rules": ok([]) })
    renderRoute("/split-rules", <SplitRulesPage />)
    expect(await screen.findByText("No split rules yet")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Create rule" }))
    expect(await screen.findByRole("heading", { name: "Create Split Rule" })).toBeInTheDocument()
  })

  it("pauses, and deletes after confirming", async () => {
    const fetchMock = api({
      "POST /split-rules/r1/pause": ok(makeRuleDetail({ status: "paused" })),
      "DELETE /split-rules/r1": new Response(null, { status: 204 }),
    })
    renderRoute("/split-rules", <SplitRulesPage />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Pause Trip savings" }))
    await waitFor(() => expect(callsTo(fetchMock, "POST", "/split-rules/r1/pause")).toHaveLength(1))

    await user.click(screen.getByRole("button", { name: "Delete Trip savings" }))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText(/Past splits and transactions are kept\./)).toBeInTheDocument()
    await user.click(within(dialog).getByRole("button", { name: "Delete" }))
    await waitFor(() => expect(callsTo(fetchMock, "DELETE", "/split-rules/r1")).toHaveLength(1))
  })

  it("opens the existing rule when creating one for a destination that has it", async () => {
    api({
      "GET /wallets": ok([makeWallet({ linked_rule: { id: "r1", name: "Trip savings", method: "percentage", value: 1250, priority: 1, status: "active" } })]),
      "GET /split-rules/r1": ok(makeRuleDetail()),
    })
    renderRoute("/split-rules", <SplitRulesPage />, "/split-rules?create=wallet:w1")
    expect(await screen.findByRole("heading", { name: "Edit Split Rule" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Create Split Rule" })).not.toBeInTheDocument()
  })

  it("explains why Run Now is unavailable", async () => {
    api({
      "GET /splits/overview": ok(makeSplitsOverview({ run_now: { allowed: false, reason_code: "NO_UNALLOCATED_FUNDS", message: null } })),
    })
    renderRoute("/split-rules", <SplitRulesPage />)
    expect(await screen.findByText("No new salary to split")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Run Now" })).toHaveAttribute("aria-disabled", "true")
  })
})
