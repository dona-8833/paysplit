import { beforeEach, describe, expect, it } from "vitest"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { AdminShell } from "@/components/layout/AdminShell"
import { jsonResponse, mockFetch, renderRoutes } from "@/test/render"

import { adminClient } from "../lib/admin-api-client"
import { resetAdminSessionState } from "../lib/admin-session"
import { countryName, ordinal } from "./manage-format"
import { UserDetailPage } from "./pages/UserDetailPage"
import { UsersPage } from "./pages/UsersPage"

const ALL = ["overview_read", "users_read", "payins_create", "executions_read", "rules_read", "destinations_read", "self_manage"]

const me = (permissions: string[]) => ({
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
  users: { total: 12, verified: 9, unverified: 3, closed: 0, by_kyc_status: { approved: 9, pending_review: 2 }, email_unverified: 0 },
  salary: { confirmed_total_minor: 0, confirmed_count: 0, confirmed_users: 0, admin_test_payins_total_minor: 0, admin_test_payins_count: 0, last_confirmed_at: null },
  payins: { eligible_users: 1, open_runs: 0, runs_last_7_days: 0 },
  recent_payin_runs: [],
}

const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  full_name: name,
  email: `${id}@company.test`,
  phone_masked: null,
  verification: "verified",
  kyc_status: "approved",
  kyc_status_label: "Approved",
  salary_account_status: "active",
  account_status: "active",
  created_at: "2026-11-21T10:00:00Z",
  payin: { eligible: true, reason_code: null, reason: null },
  country_code: "NG",
  kyc_method_label: "BVN + Biometrics ID",
  salary_account: { bank_name: "Wema Bank", account_number_masked: "******4821", currency: "NGN" },
  total_paid_minor: 170_000_000,
  salary_day: 25,
  monthly_salary_minor: 85_000_000,
  paid_this_cycle: false,
  ...extra,
})

const detail = {
  profile: {
    id: "u1",
    first_name: "Samuel",
    last_name: "Osie",
    email: "u1@company.test",
    email_verified: true,
    phone_masked: "+234******21",
    country_code: "NG",
    created_at: "2026-11-21T10:00:00Z",
    account_status: "active",
    avatar_url: null,
    closure: null,
  },
  verification: {
    status: "verified",
    kyc_status: "approved",
    kyc_status_label: "Approved",
    id_type: "nin",
    id_masked: "*******8812",
    decided_at: "2026-11-22T10:00:00Z",
    liveness_status: "passed",
    identity_status: "verified",
    method_label: "BVN + Biometrics ID",
    submitted_at: "2026-11-21T11:00:00Z",
  },
  salary_account: {
    status: "active",
    account_name: "Samuel Osie",
    account_number_masked: "******4821",
    bank_name: "Wema Bank",
    is_test: true,
    provisioned_at: "2026-11-22T10:00:00Z",
    failure_code: null,
  },
  balances: { salary_account_minor: 0, unallocated_salary_minor: 0, wallets_total_minor: 25_000_000, pending_outgoing_minor: 0 },
  counts: { wallets: 3, beneficiaries: 2, beneficiary_categories: 1, active_rules: 4, salary_payments: 2, executions: 2 },
  schedule: { expected_day: 25, next_expected_date: "2026-12-25", label: null, monthly_salary_minor: 85_000_000, cycle_status: "upcoming" },
  total_paid_minor: 170_000_000,
  payin: { eligible: true, reason_code: null, reason: null },
  last_payin_run: null,
}

const rule = (id: string, name: string, status: string) => ({
  id,
  name,
  destination: { type: "wallet", id: "w1", name: "Rent", category: "housing", masked_account: null, archived: false },
  method: "percentage",
  fixed_amount_minor: null,
  percentage_bp: 1000,
  priority: 1,
  status,
  deleted_at: null,
  version: 1,
  readiness: { ready: true, reasons: [] },
  last_execution: null,
  allocated_this_month_minor: 8_500_000,
  created_at: "2026-11-23T10:00:00Z",
  updated_at: "2026-11-23T10:00:00Z",
})

function serve(permissions = ALL, users = [row("u1", "Samuel Osie")], total = users.length) {
  const fetchMock = mockFetch()
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input))
    const path = url.pathname
    if (path.endsWith("/admin/me")) return jsonResponse(200, me(permissions))
    if (path.endsWith("/admin/overview")) return jsonResponse(200, overview)
    if (path.endsWith("/admin/users")) return jsonResponse(200, { items: users, next_cursor: null, total_estimate: total })
    if (path.endsWith("/admin/users/u1")) return jsonResponse(200, detail)
    if (path.endsWith("/split-rules"))
      return jsonResponse(200, { items: [rule("r1", "Rent savings", "active"), rule("r2", "Holiday fund", "paused")] })
    if (path.endsWith("/transactions")) return jsonResponse(200, { items: [], next_cursor: null, total: 0 })
    return jsonResponse(404, {})
  })
  return fetchMock
}

const routes = [
  {
    path: "/admin",
    element: <AdminShell />,
    children: [
      { path: "users", element: <UsersPage /> },
      { path: "users/:userId", element: <UserDetailPage /> },
    ],
  },
]

beforeEach(() => {
  adminClient.resetSession()
  resetAdminSessionState()
  adminClient.setAccessToken("admin-token")
})

describe("manage users list (Figma Manage Users)", () => {
  it("formats pay days and countries", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 25].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "25th"])
    expect(countryName("NG")).toBe("Nigeria")
  })

  it("shows the counts and each employee's account, pay and action", async () => {
    serve(ALL, [
      row("u1", "Samuel Osie"),
      row("u2", "Ada Eze", { paid_this_cycle: true }),
      row("u3", "Tunde Bakare", { payin: { eligible: false, reason_code: "kyc", reason: "ID not approved yet" }, salary_account: null }),
    ])
    renderRoutes(routes, "/admin/users")

    const summary = await screen.findByRole("region", { name: "Summary" })
    expect(await within(summary).findByRole("link", { name: /Total Users\s*12/ })).toHaveAttribute("href", "/admin/users")
    expect(within(summary).getByRole("link", { name: /Verified Users\s*9\s*75% verification rate/ })).toBeInTheDocument()
    expect(within(summary).getByRole("link", { name: /Pending Verification\s*2/ })).toHaveAttribute("href", "/admin/users?kyc_status=pending_review")

    const table = await screen.findByRole("table", { name: "All Employee" })
    const samuel = within(table).getByText("Samuel Osie").closest("tr") as HTMLElement
    expect(within(samuel).getByText("Nigeria")).toBeInTheDocument()
    expect(within(samuel).getByText("Wema Bank / PaySplit")).toBeInTheDocument()
    expect(within(samuel).getByText("25th")).toBeInTheDocument()
    expect(within(samuel).getByRole("link", { name: "Pay salary to Samuel Osie" })).toHaveAttribute("href", expect.stringContaining("u1"))
    expect(within(samuel).getByRole("link", { name: "View Samuel Osie" })).toHaveAttribute("href", "/admin/users/u1")

    const ada = within(table).getByText("Ada Eze").closest("tr") as HTMLElement
    expect(within(ada).getByText("Paid")).toBeInTheDocument()
    expect(within(ada).queryByRole("link", { name: /Pay salary/ })).toBeNull()

    const tunde = within(table).getByText("Tunde Bakare").closest("tr") as HTMLElement
    expect(within(tunde).getByText("Not eligible")).toHaveAttribute("title", "ID not approved yet")
  })

  it("filters by verification and pages by offset", async () => {
    const fetchMock = serve(ALL, Array.from({ length: 10 }, (_, i) => row(`u${i + 1}`, `Person ${i + 1}`)), 25)
    const { router } = renderRoutes(routes, "/admin/users")
    await screen.findByRole("table", { name: "All Employee" })

    await userEvent.click(screen.getByRole("button", { name: "Verified" }))
    expect(router.state.location.search).toBe("?verification=verified")
    await expect
      .poll(() => fetchMock.mock.calls.some(([input]) => String(input).includes("verification=verified")))
      .toBe(true)

    await userEvent.click(await screen.findByRole("button", { name: "Next page" }))
    expect(screen.getByText("Showing 10 of 25 employees")).toBeInTheDocument()
    expect(new URLSearchParams(router.state.location.search).get("page")).toBe("2")
    await expect.poll(() => fetchMock.mock.calls.some(([input]) => String(input).includes("cursor=10"))).toBe(true)
  })

  it("hides Pay salary from a role that can't start pay-ins", async () => {
    serve(["users_read", "self_manage"])
    renderRoutes(routes, "/admin/users")
    const table = await screen.findByRole("table", { name: "All Employee" })
    await within(table).findByText("Samuel Osie")
    expect(within(table).queryByRole("link", { name: /Pay salary/ })).toBeNull()
    expect(screen.queryByRole("region", { name: "Summary" })).toBeNull()
  })
})

describe("manage users detail (Figma Manage Users user page)", () => {
  it("shows the profile header, the four counts and the tabs the role allows", async () => {
    serve()
    renderRoutes(routes, "/admin/users/u1")

    expect(await screen.findByRole("heading", { name: "Samuel Osie" })).toBeInTheDocument()
    const summary = screen.getByRole("region", { name: "Summary" })
    expect(within(summary).getByRole("button", { name: /Active Wallet\s*3\s*Cumulative balance: NGN 250,000/ })).toBeInTheDocument()
    expect(within(summary).getByRole("button", { name: /Saved Beneficiaries\s*2\s*Across 1 category/ })).toBeInTheDocument()
    expect(within(summary).getByRole("button", { name: /Expected Salary Date\s*25th of month/ })).toBeInTheDocument()

    const tabs = within(screen.getByRole("tablist", { name: "User details" })).getAllByRole("tab")
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Transactions", "Split", "Wallets", "Beneficiary", "Profile & Verification"])
    expect(tabs[0]).toHaveAttribute("aria-selected", "true")
  })

  it("opens the split tab from its count and filters active rules", async () => {
    serve()
    const { router } = renderRoutes(routes, "/admin/users/u1")
    await userEvent.click(await screen.findByRole("button", { name: /Active Split Rule\s*4/ }))
    expect(router.state.location.search).toBe("?tab=split")
    expect(screen.getByRole("tab", { name: "Split" })).toHaveAttribute("aria-selected", "true")

    const panel = screen.getByRole("tabpanel")
    const table = await within(panel).findByRole("table", { name: "All Split Rules" })
    expect(within(table).getByText("Rent savings")).toBeInTheDocument()
    expect(within(table).getByText("Holiday fund")).toBeInTheDocument()
    const cards = within(panel).getByRole("list", { name: "Split rules" })
    expect(within(cards).getAllByText("10% → Rent (wallet)")).toHaveLength(2)
    await userEvent.click(within(panel).getByRole("button", { name: "Active" }))
    expect(within(table).queryByText("Holiday fund")).toBeNull()
    expect(within(table).getByText("Rent savings")).toBeInTheDocument()
  })

  it("only offers the tabs the role can open", async () => {
    serve(["users_read", "self_manage"])
    renderRoutes(routes, "/admin/users/u1")
    await screen.findByRole("heading", { name: "Samuel Osie" })
    const tabs = within(screen.getByRole("tablist", { name: "User details" })).getAllByRole("tab")
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Profile & Verification"])
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Wema Bank")
  })
})
