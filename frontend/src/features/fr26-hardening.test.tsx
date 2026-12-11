import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { SecurityActivity } from "@/features/settings/components/SecurityActivity"
import { SystemStatusBanner } from "@/features/system/SystemStatusBanner"
import { TraceSection } from "@/features/transactions/components/TraceSection"
import type { TransactionTrace } from "@/features/transactions/types"
import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { jsonResponse, renderRoute, serveApi } from "@/test/render"

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

const calls = (fetchMock: ReturnType<typeof serveApi>, part: string) =>
  fetchMock.mock.calls.filter(([input]) => new URL(String(input)).pathname.endsWith(part))

const activity = (id: string, outcome: string, label: string) => ({
  id,
  action: "login",
  label,
  category: "sign_in",
  outcome,
  at: "2026-12-10T09:00:00Z",
  ip_masked: "102.89.•.•",
  device: "Chrome on Android",
})

describe("security activity (FR-26)", () => {
  it("tags blocked and failed events, lists them, and loads more with the cursor", async () => {
    const fetchMock = serveApi({
      "GET /me/security-activity": [
        jsonResponse(200, {
          items: [activity("a1", "success", "Signed in"), activity("a2", "denied", "Sign-in blocked")],
          next_cursor: "c2",
        }),
        jsonResponse(200, { items: [activity("a3", "failed", "Password change failed")], next_cursor: null }),
      ],
    })
    renderRoute("/settings", <SecurityActivity />)

    const list = await screen.findByRole("list", { name: "Recent security activity" })
    expect(within(list).getAllByRole("listitem")).toHaveLength(2)
    expect(within(list).getByText("Blocked")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "contact support" })).toHaveAttribute("href", expect.stringMatching(/^mailto:/))

    await userEvent.click(screen.getByRole("button", { name: "Load more" }))
    expect(await within(list).findByText("Failed")).toBeInTheDocument()
    expect(within(list).getAllByRole("listitem")).toHaveLength(3)
    expect(new URL(String(calls(fetchMock, "/me/security-activity")[1][0])).searchParams.get("cursor")).toBe("c2")
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
  })

  it("offers a retry when it can't load", async () => {
    serveApi({ "GET /me/security-activity": jsonResponse(500, { error: { code: "INTERNAL_ERROR", message: "x" } }) })
    renderRoute("/settings", <SecurityActivity />)
    expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument()
  })
})

const TRACE: TransactionTrace = {
  transaction: { id: "t1", reference: "PS-TX-1", type: "split_transfer", type_label: "Split", status: "pending", display_status: "pending" },
  salary_payments: [{ id: "s1", reference: "PS-SAL-1", amount_minor: 50_000_000, confirmed_at: "2026-12-01T08:00:00Z", pay_cycle: "2026-12" }],
  execution: { id: "e1", reference: "PS-EX-1", trigger: "automatic", pay_cycle: "2026-12", status: "processing", executed_at: "2026-12-01T08:05:00Z" },
  allocation: null,
  rule: { id: null, name: "Rent", version: 2, method: "percentage", value: 30, priority: 1, deleted: true },
  payout: { reference: "TRF_1", attempts: [{ attempt: 1, kind: "initiated", at: "2026-12-01T08:05:00Z", label: "Sent to the bank" }] },
  ledger: [
    {
      journal_kind: "split_allocation",
      label: "Split",
      posted_at: "2026-12-01T08:05:00Z",
      amount_minor: 15_000_000,
      from_label: "Salary Account",
      to_label: "Rent wallet",
    },
  ],
  related_transaction: null,
  executions_fed: [],
}

describe("how this happened (FR-27)", () => {
  it("is a closed disclosure that fetches the trace only when opened", async () => {
    const fetchMock = serveApi({ "GET /transactions/t1/trace": jsonResponse(200, TRACE) })
    renderRoute("/transactions/t1", <TraceSection transactionId="t1" timeZone="Africa/Lagos" />)

    const toggle = screen.getByRole("button", { name: "How this happened" })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    expect(calls(fetchMock, "/trace")).toHaveLength(0)

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute("aria-expanded", "true")
    expect(await screen.findByText(/moved from Salary Account to Rent wallet/)).toBeInTheDocument()
    expect(screen.getByText("This rule has since been deleted.")).toBeInTheDocument()
    expect(screen.getByText("Sent to the bank")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "PS-EX-1" })).toBeInTheDocument()
    expect(calls(fetchMock, "/trace")).toHaveLength(1)
  })
})

describe("system status banner (FR-28)", () => {
  const delayed = jsonResponse(200, { payouts: { state: "delayed", message: null, since: "2026-12-10T09:00:00Z" } })

  it("shows the delay on watched pages without naming the provider and can't be dismissed", async () => {
    serveApi({ "GET /system/status": delayed })
    renderRoute("/dashboard", <SystemStatusBanner />)
    const status = screen.getByRole("status")
    expect(await within(status).findByText(/taking longer than usual/)).toBeInTheDocument()
    expect(status.textContent).not.toMatch(/paystack/i)
    expect(within(status).queryByRole("button")).not.toBeInTheDocument()
  })

  it("doesn't ask on pages that don't watch payouts", async () => {
    const fetchMock = serveApi({ "GET /system/status": delayed })
    renderRoute("/settings", <SystemStatusBanner />)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(calls(fetchMock, "/system/status")).toHaveLength(0)
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("shows nothing when payouts are fine or the status can't be read", async () => {
    const fetchMock = serveApi({ "GET /system/status": jsonResponse(200, { payouts: { state: "ok" } }) })
    renderRoute("/splits", <SystemStatusBanner />)
    await waitFor(() => expect(calls(fetchMock, "/system/status")).toHaveLength(1))
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })
})
