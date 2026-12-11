import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Outlet } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { AdminShell } from "@/components/layout/AdminShell"
import { clearAccessToken, getAccessToken, setAccessToken } from "@/lib/api-client"
import { FORBIDDEN_MESSAGE } from "@/lib/errors"
import { UNCONFIRMED_MESSAGE } from "@/lib/idempotency"
import { apiErrorBody, jsonResponse, renderRoutes, serveApi } from "@/test/render"

import { RequireAdmin } from "./guards"
import { AdminLoginPage, NOT_ADMIN_MESSAGE } from "./pages/AdminLoginPage"
import { AdminOverviewPage } from "./pages/AdminOverviewPage"
import { AdminUserDetailPage } from "./pages/AdminUserDetailPage"
import { AdminUsersPage } from "./pages/AdminUsersPage"
import type { AdminMe, AdminOverview, AdminUserDetail, AdminUserProfile, AdminUserRow, Page } from "./types"

const ok = (body: unknown) => jsonResponse(200, body)
const fail = (status: number, code: string, message = "Refused") => jsonResponse(status, apiErrorBody(code, message))
const page = <T,>(items: T[], total = items.length): Page<T> => ({ items, total, page: 1, page_size: 10 })
const callsTo = (fetchMock: ReturnType<typeof serveApi>, method: string, suffix: string) =>
  fetchMock.mock.calls.filter(([input, init]) => (init?.method ?? "GET") === method && new URL(String(input)).pathname.endsWith(suffix))

const ME: AdminMe = {
  id: "a1",
  first_name: "Marcus",
  last_name: "Vance",
  email: "marcus@paysplit.test",
  phone_masked: "+234 803 ••• 1928",
  role: "super_admin",
  role_label: "Super Admin",
  created_at: "2025-01-15T09:00:00Z",
  password_updated_at: "2026-04-24T09:00:00Z",
}

const OVERVIEW: AdminOverview = {
  total_users: 8,
  verified_users: 5,
  pending_verification: 1,
  verification_rate_percent: 62.5,
  salary_paid_minor: 5_561_250_000,
  salary_paid_user_count: 7,
  test_mode: true,
}

function userRow(overrides: Partial<AdminUserRow> = {}): AdminUserRow {
  return {
    id: "u1",
    first_name: "Samuel",
    last_name: "Osie",
    email: "samuel@example.com",
    country: "Nigeria",
    joined_at: "2025-11-21T11:00:00Z",
    status: "active",
    kyc_status: "verified",
    kyc_method: "BVN + Biometrics ID",
    salary_account: { bank_name: "Providus Bank / PaySplit", account_masked: "******6373" },
    total_paid_minor: 285_000_000,
    pay_day: 28,
    salary_amount_minor: 25_000_000,
    paid_this_cycle: false,
    ...overrides,
  }
}

const DETAIL: AdminUserDetail = {
  id: "u1",
  first_name: "Samuel",
  last_name: "Osie",
  email: "samuel@example.com",
  country: "Nigeria",
  joined_at: "2026-02-14T09:00:00Z",
  kyc_status: "verified",
  status: "active",
  stats: {
    wallets: 3,
    wallets_balance_minor: 278_000_000,
    beneficiaries: 4,
    beneficiary_categories: 3,
    active_split_rules: 3,
    expected_salary_day: 25,
  },
}

const PROFILE: AdminUserProfile = {
  salary_account: { account_masked: "******4756", account_name: "Samuel Osie", bank_name: "Providus Bank / PaySplit" },
  salary_amount_minor: 25_000_000,
  phone_masked: "+234 803 ••• 1928",
  government_id_masked: "******4821",
  kyc_checks: [
    { key: "liveness", label: "Biometric Selfie", status: "approved", submitted_at: "2026-02-14T09:00:00Z", reviewed_by: "Automated Liveness AI" },
    { key: "bvn", label: "BVN", status: "pending", submitted_at: "2026-02-14T09:00:00Z", reviewed_by: null },
  ],
}

const ADMIN_ROUTES = [
  { path: "/admin/login", element: <AdminLoginPage /> },
  {
    element: <RequireAdmin />,
    children: [
      {
        path: "/admin",
        element: <AdminShell />,
        children: [
          { index: true, element: <AdminOverviewPage /> },
          { path: "users", element: <AdminUsersPage /> },
          { path: "users/:userId", element: <AdminUserDetailPage /> },
        ],
      },
    ],
  },
  { path: "/dashboard", element: <Outlet /> },
]

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("admin access", () => {
  it("refuses a signed-in account without an admin role, without showing admin data", async () => {
    const fetchMock = serveApi({ "GET /admin/me": fail(403, "ADMIN_ONLY", "Admins only") })
    renderRoutes(ADMIN_ROUTES, "/admin/users")
    expect(await screen.findByText(FORBIDDEN_MESSAGE)).toBeInTheDocument()
    expect(screen.queryByText("Admins only")).not.toBeInTheDocument()
    expect(callsTo(fetchMock, "GET", "/admin/users")).toHaveLength(0)
  })

  it("sends people without a session to the admin sign-in and back afterwards", async () => {
    clearAccessToken()
    const fetchMock = serveApi({
      "POST /auth/login": ok({ access_token: "jwt", token_type: "bearer", user: { id: "a1", email: ME.email, first_name: "Marcus", last_name: "Vance" } }),
      "GET /admin/me": ok(ME),
      "GET /admin/overview": ok(OVERVIEW),
      "GET /admin/users": ok(page([userRow()])),
    })
    const { router } = renderRoutes(ADMIN_ROUTES, "/admin/users?type=verified")
    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/login"))

    const user = userEvent.setup()
    await user.type(screen.getByLabelText("Email"), ME.email)
    await user.type(screen.getByLabelText("Password"), "Secret-pass1")
    await user.click(screen.getByRole("button", { name: "Confirm" }))

    await waitFor(() => expect(`${router.state.location.pathname}${router.state.location.search}`).toBe("/admin/users?type=verified"))
    expect(callsTo(fetchMock, "GET", "/admin/me").length).toBeGreaterThan(0)
  })

  it("signs a non-admin straight back out of the admin sign-in", async () => {
    clearAccessToken()
    serveApi({
      "POST /auth/login": ok({ access_token: "jwt", token_type: "bearer", user: { id: "u1", email: "sam@example.com", first_name: "Sam", last_name: "O" } }),
      "GET /admin/me": fail(403, "ADMIN_ONLY"),
    })
    renderRoutes(ADMIN_ROUTES, "/admin/login")
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("Email"), "sam@example.com")
    await user.type(screen.getByLabelText("Password"), "Secret-pass1")
    await user.click(screen.getByRole("button", { name: "Confirm" }))
    expect(await screen.findByText(NOT_ADMIN_MESSAGE)).toBeInTheDocument()
    expect(getAccessToken()).toBeNull()
  })
})

describe("overview and users", () => {
  it("greets the admin and shows totals, recent users and salary payments", async () => {
    serveApi({
      "GET /admin/me": ok(ME),
      "GET /admin/overview": ok(OVERVIEW),
      "GET /admin/users": ok(page([userRow()], 8)),
      "GET /admin/salary-payments": ok(
        page([{ id: "p1", reference: "pay-sal-8374", user: { id: "u1", name: "Samuel Osie", email: "samuel@example.com" }, status: "successful", display_status: "successful", amount_minor: 85_000_000, confirmed_at: "2026-12-01T09:00:00Z" }]),
      ),
    })
    renderRoutes(ADMIN_ROUTES, "/admin")
    expect(await screen.findByRole("heading", { level: 1, name: /, Marcus!$/ })).toBeInTheDocument()
    expect(await screen.findByText("63% verification rate")).toBeInTheDocument()
    expect(screen.getByText("₦55,612,500.00")).toBeInTheDocument()
    const users = screen.getByRole("table", { name: "Recent Users" })
    expect(within(users).getByText("Samuel Osie")).toBeInTheDocument()
    expect(within(users).getByRole("link", { name: "View Samuel Osie" })).toHaveAttribute("href", "/admin/users/u1")
    expect(screen.getByRole("table", { name: "Recent Salary payment" })).toHaveTextContent("Successful")
  })

  it("filters by verification, masks salary accounts and only offers Pay salary in test mode", async () => {
    const fetchMock = serveApi({
      "GET /admin/me": ok(ME),
      "GET /admin/overview": ok({ ...OVERVIEW, test_mode: false }),
      "GET /admin/users": ok(page([userRow(), userRow({ id: "u2", first_name: "Ada", paid_this_cycle: true })], 2)),
    })
    renderRoutes(ADMIN_ROUTES, "/admin/users")
    const table = await screen.findByRole("table", { name: "All Users" })
    expect(within(table).getAllByText("••6373 NGN")).toHaveLength(2)
    expect(within(table).getByText("Paid")).toBeInTheDocument()
    expect(within(table).queryByRole("button", { name: /Pay salary/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Verified" }))
    await waitFor(() => {
      const last = callsTo(fetchMock, "GET", "/admin/users").at(-1)
      expect(new URL(String(last?.[0])).searchParams.get("kyc")).toBe("verified")
    })
  })

  it("pays a test salary once, and retries an unknown outcome with the same key", async () => {
    const fetchMock = serveApi({
      "GET /admin/me": ok(ME),
      "GET /admin/overview": ok(OVERVIEW),
      "GET /admin/users": ok(page([userRow()])),
      "POST /admin/users/u1/test-salary-credits": [
        fail(503, "PROVIDER_UNAVAILABLE"),
        ok({ id: "c1", reference: "TEST-1", amount_minor: 25_000_000, status: "successful" }),
      ],
    })
    renderRoutes(ADMIN_ROUTES, "/admin/users")
    const user = userEvent.setup()
    const table = await screen.findByRole("table", { name: "All Users" })
    await user.click(await within(table).findByRole("button", { name: "Pay test salary to Samuel Osie" }))
    const dialog = screen.getByRole("dialog")
    expect(dialog).toHaveTextContent("₦250,000.00")
    await user.click(within(dialog).getByRole("button", { name: "Pay test salary" }))
    expect(await within(dialog).findByText(UNCONFIRMED_MESSAGE)).toBeInTheDocument()
    await user.click(within(dialog).getByRole("button", { name: "Retry" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    const posts = callsTo(fetchMock, "POST", "/test-salary-credits")
    expect(posts).toHaveLength(2)
    const key = (call: (typeof posts)[number]) => new Headers(call[1]?.headers).get("Idempotency-Key")
    expect(key(posts[0])).toBeTruthy()
    expect(key(posts[1])).toBe(key(posts[0]))
    expect(JSON.parse(String(posts[0][1]?.body))).toEqual({ amount_minor: 25_000_000 })
  })

  it("hides Pay salary in a production build even if the server says test mode", async () => {
    vi.stubEnv("VITE_APP_ENV", "production")
    serveApi({ "GET /admin/me": ok(ME), "GET /admin/overview": ok(OVERVIEW), "GET /admin/users": ok(page([userRow()])) })
    renderRoutes(ADMIN_ROUTES, "/admin/users")
    await screen.findByRole("table", { name: "All Users" })
    expect(screen.queryByRole("button", { name: /Pay salary/ })).not.toBeInTheDocument()
  })
})

describe("user details", () => {
  it("shows the header and stats, and switches tabs from the URL and keyboard", async () => {
    const fetchMock = serveApi({
      "GET /admin/me": ok(ME),
      "GET /admin/users/u1": ok(DETAIL),
      "GET /admin/users/u1/transactions": ok(
        page([{ id: "t1", reference: "PAY-1", description: "Transfer to Funke Adebayo", kind: "beneficiary", direction: "out", category: "food", created_at: "2025-11-21T11:00:00Z", status: "pending", display_status: "retrying", is_uncertain: true, amount_minor: 85_000_000 }]),
      ),
      "GET /admin/users/u1/profile": ok(PROFILE),
    })
    const { router } = renderRoutes(ADMIN_ROUTES, "/admin/users/u1")
    expect(await screen.findByRole("heading", { name: "Samuel Osie" })).toBeInTheDocument()
    expect(screen.getByText("25th of month")).toBeInTheDocument()

    const activity = await screen.findByRole("table", { name: "Financial Activity" })
    expect(within(activity).getByText("Retrying")).toBeInTheDocument()
    expect(within(activity).queryByText(/Failed/)).not.toBeInTheDocument()

    const tabs = screen.getByRole("tablist", { name: "User details" })
    within(tabs).getByRole("tab", { name: "Transactions" }).focus()
    await userEvent.keyboard("{ArrowLeft}")
    expect(within(tabs).getByRole("tab", { name: "Profile & Verification" })).toHaveAttribute("aria-selected", "true")
    await waitFor(() => expect(router.state.location.search).toBe("?tab=profile"))

    const panel = screen.getByRole("tabpanel")
    expect(await within(panel).findByText("••4756")).toBeInTheDocument()
    expect(within(panel).queryByText(/1029384756|4756\d/)).not.toBeInTheDocument()
    expect(within(panel).getByText("Approved")).toBeInTheDocument()
    expect(within(panel).getByText("by: Automated Liveness AI")).toBeInTheDocument()
    expect(callsTo(fetchMock, "GET", "/admin/users/u1/split-rules")).toHaveLength(0)
  })

  it("explains a user that doesn't exist", async () => {
    serveApi({ "GET /admin/me": ok(ME), "GET /admin/users/missing": fail(404, "NOT_FOUND") })
    renderRoutes(ADMIN_ROUTES, "/admin/users/missing")
    expect(await screen.findByText(/We couldn't find that/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Back to users" })).toHaveAttribute("href", "/admin/users")
  })
})
