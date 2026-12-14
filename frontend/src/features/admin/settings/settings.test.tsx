import { beforeEach, describe, expect, it } from "vitest"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { jsonResponse, mockFetch, renderRoutes } from "@/test/render"

import { AdminStepUpProvider } from "../components/AdminStepUpProvider"
import { adminClient } from "../lib/admin-api-client"
import { resetAdminSessionState } from "../lib/admin-session"
import { SettingsPage } from "./pages/SettingsPage"

const me = {
  id: "a1",
  email: "marcus@paysplit.test",
  first_name: "Marcus",
  last_name: "Vance",
  phone_e164: "+2348034567890",
  phone_masked: "+234 803 ••• 7890",
  role: "admin",
  role_label: "Super Admin",
  permissions: ["self_manage"],
  last_sign_in_at: null,
  password_changed_at: "2024-04-24T10:00:00Z",
  created_at: "2025-01-15T10:00:00Z",
  session: { idle_timeout_seconds: 1800, absolute_expires_at: "2030-01-01T00:00:00Z" },
}

const demoAccount = {
  enabled: true,
  email: "test@gmail.com",
  account: { created_at: "2026-12-01T10:00:00Z", email_verified: true, kyc_status: "approved", salary_account_status: "active" },
}

function serve(admin: typeof me = me) {
  const fetchMock = mockFetch()
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input))
    const method = init?.method ?? "GET"
    if (url.pathname.endsWith("/admin/me") && method === "GET") return jsonResponse(200, admin)
    if (url.pathname.endsWith("/admin/demo-account") && method === "GET") return jsonResponse(200, demoAccount)
    if (url.pathname.endsWith("/admin/demo-account/reset") && method === "POST") return jsonResponse(200, { ...demoAccount, account: null })
    if (url.pathname.endsWith("/admin/me") && method === "PATCH") return jsonResponse(200, { ...me, ...JSON.parse(String(init?.body)) })
    if (url.pathname.endsWith("/activity")) return jsonResponse(200, { items: [], next_cursor: null })
    if (url.pathname.endsWith("/sign-out")) return new Response(null, { status: 204 })
    return jsonResponse(404, {})
  })
  return fetchMock
}

const routes = [{ path: "/admin/settings", element: <AdminStepUpProvider><SettingsPage /></AdminStepUpProvider> }]

beforeEach(() => {
  adminClient.resetSession()
  resetAdminSessionState()
  adminClient.setAccessToken("admin-token")
})

describe("admin settings (Figma admin Setting)", () => {
  it("shows the admin's card, details and password section as designed", async () => {
    serve()
    renderRoutes(routes, "/admin/settings")

    expect(await screen.findByRole("heading", { level: 1, name: "Setting" })).toBeInTheDocument()
    const card = screen.getByRole("region", { name: "Your account" })
    expect(within(card).getByRole("heading", { name: "Marcus Vance" })).toBeInTheDocument()
    expect(within(card).getByText("Super Admin")).toBeInTheDocument()
    expect(within(card).getByText("2025-01-15")).toBeInTheDocument()
    expect(within(card).getByRole("button", { name: "Sign Out" })).toBeInTheDocument()

    const details = screen.getByRole("form", { name: "Personal details" })
    expect(within(details).getByLabelText("First name")).toHaveValue("Marcus")
    expect(within(details).getByLabelText("Email address")).toHaveAttribute("readonly")
    expect(within(details).queryByRole("button", { name: "Save changes" })).toBeNull()

    const security = screen.getByRole("form", { name: "Change password" })
    expect(within(security).getByText("Last updated 24.04.2024")).toBeInTheDocument()
    expect(within(security).getByPlaceholderText("Re-enter new password")).toBeInTheDocument()
  })

  it("offers Save once a name changes and sends only what changed", async () => {
    const fetchMock = serve()
    renderRoutes(routes, "/admin/settings")
    const first = await screen.findByLabelText("First name")
    await userEvent.clear(first)
    await userEvent.type(first, "Marc")
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }))

    await expect
      .poll(() => fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH")?.[1]?.body)
      .toBe(JSON.stringify({ first_name: "Marc" }))
    expect(await screen.findByText("Saved.")).toBeInTheDocument()
  })

  it("checks the new passwords match before sending", async () => {
    const fetchMock = serve()
    renderRoutes(routes, "/admin/settings")
    await userEvent.type(await screen.findByLabelText("Current Password"), "old-password")
    await userEvent.type(screen.getByLabelText("New Password"), "new-password-1")
    await userEvent.type(screen.getByLabelText("Confirm New Password"), "new-password-2")
    await userEvent.click(screen.getByRole("button", { name: "Change password" }))
    expect(await screen.findByText(/match/i)).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/password"))).toBe(false)
  })

  it("hides the demo account from admins who can't manage it", async () => {
    serve()
    renderRoutes(routes, "/admin/settings")
    await screen.findByRole("heading", { level: 1, name: "Setting" })
    expect(screen.queryByText("Demo account")).toBeNull()
  })

  it("resets the demo account after confirming", async () => {
    const fetchMock = serve({ ...me, permissions: ["self_manage", "demo_manage"] })
    renderRoutes(routes, "/admin/settings")

    expect(await screen.findByText("Demo account")).toBeInTheDocument()
    expect(await screen.findByText("Approved")).toBeInTheDocument()
    expect(screen.getByText("Open")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Reset demo account" }))
    const dialog = await screen.findByRole("dialog")
    await userEvent.click(within(dialog).getByRole("button", { name: "Reset demo account" }))

    expect(await screen.findByText("Demo account reset. The next sign-in starts from the beginning.")).toBeInTheDocument()
    expect(screen.getByText("Fresh: created at the next sign-in")).toBeInTheDocument()
    const resets = fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/admin/demo-account/reset"))
    expect(resets).toHaveLength(1)
  })
})
