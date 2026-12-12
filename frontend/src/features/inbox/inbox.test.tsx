import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { AppShell } from "@/components/layout/AppShell"
import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { jsonResponse, renderRoutes, serveApi } from "@/test/render"

import { arrivedAgo } from "./time"
import type { InboxItem, InboxPage } from "./types"

const ok = (body: unknown) => jsonResponse(200, body)

function makeItem(overrides: Partial<InboxItem> = {}): InboxItem {
  return {
    id: "n1",
    type: "salary_received",
    title: "Salary received",
    message: "₦500,000 from Talent Nation arrived in your salary account.",
    lines: [["Amount", "₦500,000"]],
    link: "/transactions",
    created_at: new Date().toISOString(),
    read: false,
    ...overrides,
  }
}

const split = makeItem({
  id: "n2",
  type: "split_summary",
  title: "Salary split",
  message: "₦100,000 moved by your split rules.",
  link: "/splits/executions/e1",
})

function inbox(items: InboxItem[], unread = items.filter((item) => !item.read).length): InboxPage {
  return { items, next_cursor: null, unread_count: unread }
}

const ROUTES = [
  {
    element: <AppShell />,
    children: [
      { path: "/dashboard", element: <p>Dashboard page</p> },
      { path: "/transactions", element: <p>Transactions page</p> },
      { path: "/splits/executions/:id", element: <p>Split page</p> },
    ],
  },
]

beforeEach(() => setAccessToken("jwt"))
afterEach(() => clearAccessToken())

describe("in-app notifications", () => {
  it("shows the unread count on the bell and opens the list", async () => {
    const user = userEvent.setup()
    serveApi({ "GET /me/notifications/inbox": ok(inbox([split, makeItem({ read: true })])) })
    renderRoutes(ROUTES, "/dashboard")

    const bell = await screen.findByRole("button", { name: "Notifications, 1 unread" })
    await user.click(bell)
    const panel = await screen.findByRole("dialog", { name: "Notifications" })
    const items = within(panel).getAllByRole("listitem")
    expect(items.map((item) => within(item).getByRole("button").textContent)).toEqual([
      expect.stringContaining("Salary split (unread)"),
      expect.not.stringContaining("(unread)"),
    ])
  })

  it("opens a notification where it links and marks it read", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "GET /me/notifications/inbox": [ok(inbox([split])), ok(inbox([{ ...split, read: true }]))],
      "POST /me/notifications/n2/read": ok({ unread_count: 0 }),
    })
    const { router } = renderRoutes(ROUTES, "/dashboard")

    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /Salary split/ }))

    await waitFor(() => expect(router.state.location.pathname).toBe("/splits/executions/e1"))
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith("/me/notifications/n2/read") && init?.method === "POST")).toBe(true)
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument()
  })

  it("marks everything read from the panel", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "GET /me/notifications/inbox": [ok(inbox([split, makeItem()])), ok(inbox([]))],
      "POST /me/notifications/read-all": ok({ unread_count: 0 }),
    })
    renderRoutes(ROUTES, "/dashboard")

    await user.click(await screen.findByRole("button", { name: "Notifications, 2 unread" }))
    await user.click(await screen.findByRole("button", { name: "Mark all as read" }))
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/me/notifications/read-all"))).toBe(true)
    // The panel stays open over the header; the bell behind it has no badge now.
    expect(await screen.findByRole("button", { name: "Notifications", hidden: true })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Mark all as read" })).not.toBeInTheDocument()
  })

  it("shows the newest unread notification in a banner until it's dismissed", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "GET /me/notifications/inbox": [ok(inbox([split, makeItem()])), ok(inbox([split, makeItem()].map((item) => ({ ...item, read: item.id === "n2" })), 1))],
      "POST /me/notifications/n2/read": ok({ unread_count: 1 }),
    })
    renderRoutes(ROUTES, "/dashboard")

    const banner = await screen.findByText(/₦100,000 moved by your split rules\./)
    expect(banner.closest("[role=status]")).toHaveTextContent("Salary split:")
    expect(screen.getByRole("button", { name: "1 more unread" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Dismiss: Salary split" }))
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/me/notifications/n2/read"))).toBe(true)
    // The next unread one takes its place.
    expect(await screen.findByText(/₦500,000 from Talent Nation/)).toBeInTheDocument()
    expect(screen.queryByText(/₦100,000 moved by your split rules\./)).not.toBeInTheDocument()
  })

  it("shows nothing when everything is read", async () => {
    serveApi({ "GET /me/notifications/inbox": ok(inbox([makeItem({ read: true })])) })
    renderRoutes(ROUTES, "/dashboard")
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Dismiss/ })).not.toBeInTheDocument()
  })
})

describe("arrivedAgo", () => {
  const now = new Date("2026-12-12T12:00:00Z")
  it.each([
    ["2026-12-12T11:59:30Z", "Just now"],
    ["2026-12-12T11:55:00Z", "5m ago"],
    ["2026-12-12T09:00:00Z", "3h ago"],
    ["2026-12-11T09:00:00Z", "Yesterday"],
    ["2026-12-01T09:00:00Z", "1 Dec"],
  ])("%s reads %s", (value, expected) => {
    expect(arrivedAgo(value, now)).toBe(expected)
  })
})
