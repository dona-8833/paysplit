import { beforeEach, describe, expect, it } from "vitest"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { AdminShell } from "@/components/layout/AdminShell"
import { jsonResponse, mockFetch, renderRoutes } from "@/test/render"

import { adminClient } from "../lib/admin-api-client"
import { resetAdminSessionState } from "../lib/admin-session"
import { greeting, longDate } from "./greeting"
import { OverviewPage } from "./pages/OverviewPage"

const ALL = ["overview_read", "users_read", "salary_payments_read", "payins_read", "self_manage"]

const me = (permissions = ALL) => ({
  id: "a1",
  email: "ops@paysplit.test",
  first_name: "Marcus",
  last_name: "Bello",
  phone_e164: null,
  phone_masked: null,
  role: "admin",
  role_label: "Administrator",
  permissions,
  last_sign_in_at: null,
  password_changed_at: null,
  session: { idle_timeout_seconds: 1800, absolute_expires_at: "2030-01-01T00:00:00Z" },
})

const overview = {
  as_of: "2026-12-12T10:00:00Z",
  environment: { payments_provider: "fake", mode: "test", label: "Fake provider" },
  users: { total: 8, verified: 5, unverified: 3, closed: 0, by_kyc_status: { approved: 5, pending_review: 1 }, email_unverified: 0 },
  salary: { confirmed_total_minor: 5_561_250_000, confirmed_count: 9, confirmed_users: 7, admin_test_payins_total_minor: 0, admin_test_payins_count: 0, last_confirmed_at: null },
  payins: { eligible_users: 2, open_runs: 1, runs_last_7_days: 1 },
  recent_payin_runs: [],
}

const user = {
  id: "u1",
  full_name: "Samuel Osie",
  email: "samuel@company.test",
  phone_masked: null,
  verification: "verified",
  kyc_status: "approved",
  kyc_status_label: "Approved",
  salary_account_status: "active",
  account_status: "active",
  created_at: "2026-11-21T10:00:00Z",
  payin: { eligible: true, reason_code: null, reason: null },
}

const payment = {
  id: "p1",
  reference: "PS-SAL-8374",
  user: { id: "u1", full_name: "Samuel Osie", email: "samuel@company.test" },
  amount_minor: 85_000_000,
  currency: "NGN",
  status: "confirmed",
  status_label: "Confirmed",
  split_state: "split",
  split_state_label: "Split",
  auto_split_skipped_reason: null,
  origin: "customer",
  origin_label: "Customer",
  is_test: false,
  pay_cycle: null,
  received_at: "2026-12-01T10:00:00Z",
  confirmed_at: null,
  provider: "fake",
  provider_reference: "ref",
}

function serve(permissions = ALL) {
  const fetchMock = mockFetch()
  fetchMock.mockImplementation(async (input) => {
    const url = String(input)
    if (url.includes("/admin/me")) return jsonResponse(200, me(permissions))
    if (url.includes("/admin/overview")) return jsonResponse(200, overview)
    if (url.includes("/admin/users")) return jsonResponse(200, { items: [user], next_cursor: null, total_estimate: 8 })
    if (url.includes("/admin/salary-payments")) return jsonResponse(200, { items: [payment], next_cursor: null, total_estimate: 9 })
    return jsonResponse(404, {})
  })
  return fetchMock
}

const routes = [{ path: "/admin", element: <AdminShell />, children: [{ index: true, element: <OverviewPage /> }] }]

beforeEach(() => {
  adminClient.resetSession()
  resetAdminSessionState()
  adminClient.setAccessToken("admin-token")
})

describe("admin overview (Figma Admin Dashboard)", () => {
  it("greets by the Lagos time of day and writes the date out", () => {
    expect(greeting(new Date("2026-12-12T08:00:00Z"))).toBe("Good Morning") // 09:00 WAT
    expect(greeting(new Date("2026-12-12T13:00:00Z"))).toBe("Good Afternoon")
    expect(greeting(new Date("2026-12-12T18:00:00Z"))).toBe("Good Evening")
    expect(longDate(new Date("2026-12-12T10:00:00Z"))).toEqual(["Saturday", "December 12th, 2026"])
    expect(longDate(new Date("2026-12-01T10:00:00Z"))[1]).toBe("December 1st, 2026")
    expect(longDate(new Date("2026-12-11T10:00:00Z"))[1]).toBe("December 11th, 2026")
  })

  it("shows the four counts, recent users and recent salary payments", async () => {
    const fetchMock = serve()
    renderRoutes(routes, "/admin")

    expect(await screen.findByRole("heading", { level: 1, name: /, Marcus!$/ })).toBeInTheDocument()
    const summary = screen.getByRole("region", { name: "Summary" })
    expect(await within(summary).findByRole("link", { name: /Total Users\s*8/ })).toHaveAttribute("href", "/admin/users")
    expect(within(summary).getByRole("link", { name: /Verified Users\s*5\s*63% verification rate/ })).toHaveAttribute("href", "/admin/users?verification=verified")
    expect(within(summary).getByRole("link", { name: /Pending Verification\s*1/ })).toHaveAttribute("href", "/admin/users?kyc_status=pending_review")
    expect(within(summary).getByRole("link", { name: /Total Salary Paid\s*₦55,612,500\s*disbursed to 7 employees/ })).toBeInTheDocument()

    const users = screen.getByRole("table", { name: "Recent users" })
    expect(await within(users).findByText("samuel@company.test")).toBeInTheDocument()
    expect(within(users).getByRole("link", { name: "View Samuel Osie" })).toHaveAttribute("href", "/admin/users/u1")
    expect(screen.getByText("Showing 1 of 8 users")).toBeInTheDocument()

    const payments = screen.getByRole("table", { name: "Recent salary payments" })
    expect(await within(payments).findByText("PS-SAL-8374")).toBeInTheDocument()
    expect(within(payments).getByText("₦850,000")).toBeInTheDocument()
    expect(screen.getByText("Showing 1 of 9 payments")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "View Full Ledger" })).toHaveAttribute("href", "/admin/salary-payments")

    const urls = fetchMock.mock.calls.map(([input]) => String(input))
    expect(urls.some((url) => url.includes("/admin/users?") && url.includes("limit=7") && url.includes("sort=-created_at"))).toBe(true)
    expect(urls.some((url) => url.includes("/admin/salary-payments?") && url.includes("limit=7"))).toBe(true)
  })

  it("searches recent users with the box in the panel", async () => {
    const fetchMock = serve()
    renderRoutes(routes, "/admin")
    await userEvent.type(await screen.findByLabelText("Search recent users"), "osie")
    await expect.poll(() => fetchMock.mock.calls.some(([input]) => String(input).includes("q=osie"))).toBe(true)
  })

  it("has the design's header: tabs, search, alerts and the admin's menu", async () => {
    serve()
    renderRoutes(routes, "/admin")
    const nav = await screen.findByRole("navigation", { name: "Admin" })
    expect(await within(nav).findByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page")
    expect(within(nav).getByRole("link", { name: "Manage Users" })).toHaveAttribute("href", "/admin/users")
    expect(within(nav).getByRole("link", { name: "Settings" })).toBeInTheDocument()

    await userEvent.click(await screen.findByRole("button", { name: /^Alerts, 2 need attention/ }))
    expect(await screen.findByRole("link", { name: /1 user is waiting for ID review/ })).toHaveAttribute("href", "/admin/users?kyc_status=pending_review")
    expect(screen.getByRole("link", { name: /1 pay-in run is waiting for payment/ })).toHaveAttribute("href", "/admin/payins?status=awaiting_payment")
    await userEvent.keyboard("{Escape}")

    await userEvent.click(screen.getByRole("button", { name: /Marcus Bello, Administrator/ }))
    expect(await screen.findByRole("menuitem", { name: "Salary payments" })).toHaveAttribute("href", "/admin/salary-payments")
    expect(screen.getByRole("menuitem", { name: "Pay-ins" })).toHaveAttribute("href", "/admin/payins")
  })

  it("leaves out what the admin's role can't open", async () => {
    serve(["overview_read", "self_manage"])
    renderRoutes(routes, "/admin")
    const summary = await screen.findByRole("region", { name: "Summary" })
    await within(summary).findByText("8")
    expect(within(summary).queryByRole("link")).toBeNull()
    expect(screen.queryByRole("table")).toBeNull()
    expect(screen.queryByRole("button", { name: "Search users" })).toBeNull()
  })
})
