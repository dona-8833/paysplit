import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { makeExecution, makeExecutionDetail, makePreview } from "@/test/fixtures/split-rules"
import { jsonResponse, renderRoute, renderRoutes, serveApi } from "@/test/render"

import { RunNowModal } from "./components/RunNowModal"
import { ExecutionDetailPage } from "./ExecutionDetailPage"
import { EXECUTION_POLL_MS } from "./hooks"
import { SplitHistoryPage } from "./SplitHistoryPage"

const ok = (body: unknown, status = 200) => jsonResponse(status, body)
const fail = (status: number, code: string, message = "Refused") =>
  jsonResponse(status, { error: { code, message, fields: null, details: null } })

const callsTo = (fetchMock: ReturnType<typeof serveApi>, method: string, suffix: string) =>
  fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? "GET") === method && new URL(String(input)).pathname.endsWith(suffix),
  )
const headerOf = (call: unknown[], name: string) => new Headers((call[1] as RequestInit).headers).get(name)

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("Run Now (FR-18)", () => {
  it("previews each rule in order with what's expected to happen", async () => {
    serveApi({ "GET /me/onboarding": ok(makeOnboarding()), "GET /splits/run-now/preview": ok(makePreview()) })
    renderRoute("/", <RunNowModal open onClose={vi.fn()} />)
    expect(await screen.findByText("₦850,000.00")).toBeInTheDocument()
    expect(screen.getByText("1. Trip savings")).toBeInTheDocument()
    expect(screen.getByText("To Wallet")).toBeInTheDocument()
    expect(screen.getByText("Skipped: not enough salary left")).toBeInTheDocument()
    expect(screen.getByText("Stays in your salary account")).toBeInTheDocument()
    expect(screen.getByText("₦743,750.00")).toBeInTheDocument()
  })

  it("lists salary that is waiting to be split, with the server's reason", async () => {
    serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /splits/run-now/preview": ok(makePreview()),
      "GET /splits/overview": ok({
        unallocated_payments: [
          {
            id: "sp9",
            amount_minor: 20_000_000,
            confirmed_at: "2026-12-05T08:00:00Z",
            pay_cycle: "2026-12",
            reason_code: "CYCLE_ALREADY_SPLIT",
            message: "This pay cycle was already split.",
          },
        ],
      }),
    })
    renderRoute("/", <RunNowModal open onClose={vi.fn()} />)
    const list = await screen.findByRole("list", { name: "Salary not split yet" })
    expect(within(list).getByText("This pay cycle was already split.")).toBeInTheDocument()
    expect(within(list).getByText("₦200,000.00")).toBeInTheDocument()
  })

  it("sends one request when confirm is clicked twice", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /splits/run-now/preview": ok(makePreview()),
      "POST /splits/run-now": () => new Promise<Response>((resolve) => setTimeout(() => resolve(ok(makeExecutionDetail())), 50)),
    })
    renderRoute("/", <RunNowModal open onClose={vi.fn()} />)
    const confirm = await screen.findByRole("button", { name: "Confirm and split" })
    const user = userEvent.setup()
    await user.dblClick(confirm)
    await screen.findByRole("region", { name: "Done" })
    expect(callsTo(fetchMock, "POST", "/splits/run-now")).toHaveLength(1)
  })

  it("shows the new salary, what moves and what stays; a rule that doesn't fit is skipped, not a blocker", async () => {
    serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /splits/run-now/preview": ok(
        makePreview({
          available_minor: 5_000_000,
          required_minor: 1_000_000,
          shortfall_minor: 0,
          expected_allocated_minor: 1_000_000,
          expected_remaining_minor: 4_000_000,
        }),
      ),
    })
    renderRoute("/", <RunNowModal open onClose={vi.fn()} />)
    expect(await screen.findByText("New salary to split")).toBeInTheDocument()
    expect(screen.getByText("Moving to your rules")).toBeInTheDocument()
    expect(screen.getByText("Stays in your salary account")).toBeInTheDocument()
    expect(screen.getByText("₦40,000.00")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Confirm and split" })).toBeEnabled()
  })

  it("says when there's nothing to split", async () => {
    serveApi({ "GET /me/onboarding": ok(makeOnboarding()), "GET /splits/run-now/preview": fail(409, "NO_UNALLOCATED_FUNDS") })
    renderRoute("/", <RunNowModal open onClose={vi.fn()} />)
    expect(await screen.findByText("No new salary to split")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Confirm and split" })).not.toBeInTheDocument()
  })

  it("reuses one idempotency key across retries and shows the grouped result", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /splits/run-now/preview": ok(makePreview()),
      "POST /splits/run-now": [fail(503, "PROVIDER_UNAVAILABLE", "Try again shortly."), ok(makeExecutionDetail({ status: "pending" }))],
    })
    renderRoute("/", <RunNowModal open onClose={vi.fn()} />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Confirm and split" }))
    // A 503 may have run the split: the user is told so, and Retry resends the same key.
    expect(await screen.findByText(/We couldn't confirm this went through/)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Retry" }))

    const heading = await screen.findByRole("heading", { name: /Split pending/ })
    expect(heading).toHaveFocus()
    expect(heading.closest("[aria-live]")).toHaveAttribute("aria-live", "polite")
    const posts = callsTo(fetchMock, "POST", "/splits/run-now")
    expect(posts).toHaveLength(2)
    expect(headerOf(posts[0], "Idempotency-Key")).toBeTruthy()
    expect(headerOf(posts[1], "Idempotency-Key")).toBe(headerOf(posts[0], "Idempotency-Key"))
    expect(JSON.parse(String(posts[0][1]?.body))).toEqual({ preview_token: "pv-1" })

    expect(within(screen.getByRole("region", { name: "Done" })).getByText("Trip savings")).toBeInTheDocument()
    expect(within(screen.getByRole("region", { name: "Waiting for the bank" })).getByText("Upkeep")).toBeInTheDocument()
    expect(within(screen.getByRole("region", { name: "Skipped" })).getByText(/Needed ₦900,000.00, ₦693,750.00 was available/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "View split details" })).toHaveAttribute("href", "/splits/executions/e1")
  })

  it("reloads a stale preview and asks for a fresh review with a new key", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /splits/run-now/preview": [ok(makePreview()), ok(makePreview({ preview_token: "pv-2" }))],
      "POST /splits/run-now": [fail(409, "PREVIEW_STALE"), ok(makeExecutionDetail())],
    })
    renderRoute("/", <RunNowModal open onClose={vi.fn()} />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Confirm and split" }))
    expect(await screen.findByText("Something changed. Please review again.")).toBeInTheDocument()
    await waitFor(() => expect(callsTo(fetchMock, "GET", "/splits/run-now/preview")).toHaveLength(2))
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm and split" })).toBeEnabled())
    await user.click(screen.getByRole("button", { name: "Confirm and split" }))
    await screen.findByRole("heading", { name: /Split successful/ })

    const posts = callsTo(fetchMock, "POST", "/splits/run-now")
    expect(JSON.parse(String(posts[1][1]?.body))).toEqual({ preview_token: "pv-2" })
    expect(headerOf(posts[1], "Idempotency-Key")).not.toBe(headerOf(posts[0], "Idempotency-Key"))
  })
})

describe("split history (FR-20)", () => {
  it("lists splits with their totals and filters by status", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /splits/overview": ok({}),
      "GET /splits/executions": ok({ items: [makeExecution(), makeExecution({ id: "e2", trigger: "automatic", status: "partially_completed" })], next_cursor: null }),
    })
    const { router } = renderRoutes([{ path: "/splits", element: <SplitHistoryPage /> }], "/splits")
    expect(await screen.findByText("Automatic")).toBeInTheDocument()
    // One in the filter tabs, one on the row.
    expect(screen.getAllByText("Partially completed")).toHaveLength(2)
    expect(screen.getAllByText("₦693,750.00")).toHaveLength(2)
    expect(screen.getAllByRole("link", { name: /View split of/ })[0]).toHaveAttribute("href", "/splits/executions/e1")

    await act(() => router.navigate("/splits?type=failed"))
    await waitFor(() =>
      expect(callsTo(fetchMock, "GET", "/splits/executions").map(([input]) => new URL(String(input)).searchParams.get("status"))).toContain("failed"),
    )
  })
})

describe("split detail (FR-20)", () => {
  it("shows allocations in order with tags, skipped reasons and links, and polls while pending", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /splits/executions/e1": [ok(makeExecutionDetail({ status: "pending" })), ok(makeExecutionDetail({ status: "partially_completed" }))],
    })
    renderRoutes([{ path: "/splits/executions/:executionId", element: <ExecutionDetailPage /> }], "/splits/executions/e1")
    expect(await screen.findByRole("heading", { name: "Split PS-SPL-1" })).toBeInTheDocument()
    expect(screen.getByText("Rule deleted")).toBeInTheDocument()
    expect(screen.getByText("Archived")).toBeInTheDocument()
    expect(screen.getByText("Skipped: insufficient funds. Needed ₦900,000.00, ₦693,750.00 was available.")).toBeInTheDocument()
    expect(screen.getByText("Latest status: Waiting for the bank")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Transaction PS-T-1" })).toHaveAttribute("href", "/transactions/t1")
    expect(screen.getByRole("link", { name: "Receipt" })).toHaveAttribute("href", "/transactions/t1/receipt")

    await vi.advanceTimersByTimeAsync(EXECUTION_POLL_MS)
    expect(await screen.findByText("Partially completed")).toBeInTheDocument()
    const polled = callsTo(fetchMock, "GET", "/splits/executions/e1").length
    await vi.advanceTimersByTimeAsync(EXECUTION_POLL_MS * 2)
    expect(callsTo(fetchMock, "GET", "/splits/executions/e1")).toHaveLength(polled)
  })
})
