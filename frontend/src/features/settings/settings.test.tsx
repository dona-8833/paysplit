import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Outlet } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { StepUpProvider } from "@/features/auth/step-up/StepUpProvider"
import { clearAccessToken, getAccessToken, setAccessToken } from "@/lib/api-client"
import { formatDate } from "@/lib/format"
import { getToasts, resetToasts } from "@/lib/toast"
import { COUNTRIES, makeKycStatus, makeProfile } from "@/test/fixtures/kyc"
import { makeOnboarding, withStep } from "@/test/fixtures/onboarding"
import { makeSchedule } from "@/test/fixtures/salary-account"
import { makeClosure, makeNotificationLogItem, makePreferences } from "@/test/fixtures/settings"
import { jsonResponse, renderRoutes, serveApi } from "@/test/render"

import {
  CloseAccountPage,
  NotificationSettingsPage,
  ProfileSettingsPage,
  SalaryAccountSettingsPage,
  SecuritySettingsPage,
} from "./pages/SectionPages"
import { SettingsIndexPage, SettingsLayout } from "./pages/SettingsLayout"
import { UnsubscribePage } from "./pages/UnsubscribePage"

const ok = (body: unknown, status = 200) => jsonResponse(status, body)
const fail = (status: number, code: string, message = "Refused", fields: Record<string, string> | null = null) =>
  jsonResponse(status, { error: { code, message, fields, details: null } })

const ROUTES = [
  {
    element: (
      <StepUpProvider>
        <Outlet />
      </StepUpProvider>
    ),
    children: [
      {
        path: "/settings",
        element: <SettingsLayout />,
        children: [
          { index: true, element: <SettingsIndexPage /> },
          { path: "profile", element: <ProfileSettingsPage /> },
          { path: "salary-account", element: <SalaryAccountSettingsPage /> },
          { path: "notifications", element: <NotificationSettingsPage /> },
          { path: "security", element: <SecuritySettingsPage /> },
          { path: "close-account", element: <CloseAccountPage /> },
        ],
      },
      { path: "/notifications/unsubscribe", element: <UnsubscribePage /> },
    ],
  },
]

const ngProfile = makeProfile({
  first_name: "Ada",
  last_name: "Obi",
  country_code: "NG",
  phone_e164: "+2348034567890",
  phone_masked: "****7890",
  profile_complete: true,
  name_editable: false,
  name_locked_reason: "Your name matches your verified ID.",
  country_editable: false,
  email_masked: "a**@example.com",
})

/** Everything the settings frame reads, plus `routes`. */
function serve(routes: Parameters<typeof serveApi>[0] = {}) {
  return serveApi({
    "GET /me/onboarding": ok(makeOnboarding()),
    "GET /auth/me": ok({ id: "u1", first_name: "Ada", last_name: "Obi", email: "ada@example.com", created_at: "2024-01-15T10:00:00Z" }),
    "GET /me/profile": ok(ngProfile),
    "GET /meta/countries": ok(COUNTRIES),
    "GET /kyc/status": ok(makeKycStatus({ overall_status: "approved" })),
    ...routes,
  })
}

const calls = (fetchMock: ReturnType<typeof serveApi>, method: string, suffix: string) =>
  fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? "GET") === method && new URL(String(input)).pathname.endsWith(suffix),
  )
const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body))
const headerOf = (call: unknown[], name: string) => new Headers((call[1] as RequestInit).headers).get(name)
const toastMessages = () => getToasts().map((toast) => toast.message)

async function confirmPassword(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" })
  await user.type(within(dialog).getByLabelText("Password"), "correct-pass1")
  await user.click(within(dialog).getByRole("button", { name: "Continue" }))
}

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  resetToasts()
  vi.unstubAllGlobals()
})

describe("settings navigation", () => {
  it("opens the profile page from /settings on phones and desktop, as the design shows it", async () => {
    serve()
    const { router } = renderRoutes(ROUTES, "/settings")
    await waitFor(() => expect(router.state.location.pathname).toBe("/settings/profile"))
    expect(screen.queryByRole("navigation", { name: "Settings" })).not.toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Change password" })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Close account" })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Identity verification" })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "All settings" })).not.toBeInTheDocument()
  })

  it("keeps the section nav on the other settings pages", async () => {
    serve()
    renderRoutes(ROUTES, "/settings/security")
    const nav = await screen.findByRole("navigation", { name: "Settings" })
    expect(within(nav).getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/settings/profile")
  })
})

describe("profile (FR-25)", () => {
  it("shows Tier 1 until verified with a salary account, then Tier 2 even with no rules", async () => {
    serve()
    const first = renderRoutes(ROUTES, "/settings/profile")
    expect(await screen.findByText("Tier 1")).toBeInTheDocument()
    first.unmount()
    const verified = withStep(withStep(makeOnboarding(), "identity", { status: "complete" }), "salary_account", {
      status: "complete",
    })
    // No active rule (first_rule not complete): deleting rules or wallets never drops the tier.
    serve({ "GET /me/onboarding": ok(withStep(verified, "first_rule", { status: "action_required" })) })
    renderRoutes(ROUTES, "/settings/profile")
    expect(await screen.findByText("Tier 2")).toBeInTheDocument()
  })

  it("keeps a verified name read-only with the reason", async () => {
    serve()
    renderRoutes(ROUTES, "/settings/profile")
    expect(await screen.findByLabelText("First name")).toHaveAttribute("readonly")
    expect(screen.getByLabelText("Last name")).toHaveAttribute("readonly")
    expect(screen.getByText("Your name matches your verified ID.")).toBeInTheDocument()
    expect(screen.getByLabelText("Email address")).toHaveValue(ngProfile.email)
  })

  it("saves the employer, monthly salary and payday together", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({
      "GET /me/salary-schedule": ok(makeSchedule({ employer_name: "Talent Nation", monthly_salary_minor: 85_000_000 })),
      "PUT /me/salary-schedule": ok(makeSchedule({ employer_name: "Acme Ltd", monthly_salary_minor: 90_000_000 })),
    })
    renderRoutes(ROUTES, "/settings/profile")

    const employer = await screen.findByLabelText("Employer")
    expect(employer).toHaveValue("Talent Nation")
    const salary = screen.getByLabelText("Monthly Salary Amount")
    expect(salary).toHaveValue("₦850,000")
    expect(screen.getByLabelText("Expected Payday Day of Month")).toHaveValue("28")
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument()

    await user.clear(employer)
    await user.type(employer, "Acme Ltd")
    await user.clear(salary)
    await user.type(salary, "900000")
    const form = screen.getByRole("form", { name: "Salary income source" })
    await user.click(within(form).getByRole("button", { name: "Save changes" }))

    await waitFor(() => expect(toastMessages()).toContain("Salary details saved."))
    const puts = calls(fetchMock, "PUT", "/me/salary-schedule")
    expect(puts).toHaveLength(1)
    expect(bodyOf(puts[0])).toEqual({ expected_salary_day: 28, employer_name: "Acme Ltd", monthly_salary_minor: 90_000_000 })
  })

  it("asks for the employer and salary before saving", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({ "GET /me/salary-schedule": ok(makeSchedule()) })
    renderRoutes(ROUTES, "/settings/profile")

    await user.type(await screen.findByLabelText("Employer"), " ")
    const form = screen.getByRole("form", { name: "Salary income source" })
    await user.click(within(form).getByRole("button", { name: "Save changes" }))
    expect(await screen.findByText("Enter your employer")).toBeInTheDocument()
    expect(screen.getByText("Enter your monthly salary")).toBeInTheDocument()
    expect(calls(fetchMock, "PUT", "/me/salary-schedule")).toHaveLength(0)
  })

  it("shows notification switches per channel tab and saves a change", async () => {
    const user = userEvent.setup()
    const saved = makePreferences()
    const fetchMock = serve({
      "GET /me/notification-preferences": ok(makePreferences()),
      "PUT /me/notification-preferences": ok(saved),
    })
    renderRoutes(ROUTES, "/settings/profile")

    const tabs = await screen.findByRole("radiogroup", { name: "Notification channel" })
    const radios = within(tabs).getAllByRole("radio")
    const names = ["In-App Notifications", "SMS Alerts", "Email Notifications"]
    expect(radios).toHaveLength(names.length)
    for (const [index, name] of names.entries()) expect(radios[index]).toHaveAccessibleName(name)
    // The first channel the server can send on opens first: in-app.
    expect(within(tabs).getByRole("radio", { name: "In-App Notifications" })).toHaveAttribute("aria-checked", "true")
    // Only the money updates, as the design lists them.
    const list = screen.getByRole("list", { name: "In-App Notifications" })
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Salary received"])
    expect(screen.queryByRole("switch", { name: "Security alerts" })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "View recent notifications" })).not.toBeInTheDocument()

    await user.click(within(tabs).getByRole("radio", { name: "Email Notifications" }))
    await user.click(screen.getByRole("switch", { name: "Salary received" }))
    await waitFor(() => expect(calls(fetchMock, "PUT", "/me/notification-preferences")).toHaveLength(1))
    expect(bodyOf(calls(fetchMock, "PUT", "/me/notification-preferences")[0]).updates).toEqual([
      { type: "salary_received", channel: "email", enabled: false },
    ])

    await user.click(within(tabs).getByRole("radio", { name: "SMS Alerts" }))
    expect(screen.getByText("SMS Alerts aren't available yet.")).toBeInTheDocument()
    expect(screen.queryByRole("switch", { name: "Salary received" })).not.toBeInTheDocument()
  })

  it("says when the password was last updated, in the user's time zone", async () => {
    serve({ "GET /me/profile": ok({ ...ngProfile, password_updated_at: "2024-04-23T23:30:00Z" }) })
    renderRoutes(ROUTES, "/settings/profile")
    // 23:30 UTC is already the 24th in Lagos.
    expect(await screen.findByText("Last updated 24.04.2024")).toBeInTheDocument()
  })

  it("opens the email change from inside the email field", async () => {
    const user = userEvent.setup()
    serve()
    renderRoutes(ROUTES, "/settings/profile")
    const email = await screen.findByLabelText("Email address")
    expect(email).toHaveAccessibleDescription(/Changing it needs your password and a code sent to the new address\./)
    await user.click(screen.getByRole("button", { name: "Change email address" }))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
  })

  it("changes the password in a dialog from the security row", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({
      "PUT /auth/password": new Response(null, { status: 204 }),
      "POST /auth/refresh": ok({ access_token: "fresh-jwt", token_type: "bearer", expires_in: 900 }),
    })
    renderRoutes(ROUTES, "/settings/profile")

    await user.click(await screen.findByRole("button", { name: "Change password" }))
    const dialog = await screen.findByRole("dialog", { name: "Change password" })
    await user.type(within(dialog).getByLabelText("Current password"), "old-pass-123")
    await user.type(within(dialog).getByLabelText("New password"), "Brand-new-pass-456")
    await user.type(within(dialog).getByLabelText("Confirm new password"), "Brand-new-pass-456")
    await user.click(within(dialog).getByRole("button", { name: "Change password" }))

    await waitFor(() => expect(calls(fetchMock, "PUT", "/auth/password")).toHaveLength(1))
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Change password" })).not.toBeInTheDocument())
    expect(toastMessages()).toContain("Password changed. You've been signed out on your other devices.")
  })

  it("saves a new phone number through step-up and says so", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({
      "PATCH /me/profile": [fail(403, "STEP_UP_REQUIRED"), ok({ ...ngProfile, phone_e164: "+2348098765432" })],
      "POST /auth/step-up": ok({ step_up_token: "tok", expires_in: 300 }),
    })
    renderRoutes(ROUTES, "/settings/profile")

    const phone = await screen.findByLabelText("Phone number")
    await waitFor(() => expect(phone).toHaveValue("0803 456 7890"))
    await user.clear(phone)
    await user.type(phone, "08098765432")
    expect(screen.getByText("Saving a new number asks for your password first.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Save changes" }))
    await confirmPassword(user)

    await waitFor(() => expect(toastMessages()).toContain("Profile updated."))
    const patches = calls(fetchMock, "PATCH", "/me/profile")
    expect(patches).toHaveLength(2)
    expect(bodyOf(patches[1])).toEqual({ phone: "+2348098765432" })
    expect(headerOf(patches[1], "X-Step-Up-Token")).toBe("tok")
  })

  it("puts server field errors on the inputs", async () => {
    const user = userEvent.setup()
    serve({
      "PATCH /me/profile": fail(422, "VALIDATION_ERROR", "Check the form", { phone: "This number is already in use." }),
    })
    renderRoutes(ROUTES, "/settings/profile")
    const phone = await screen.findByLabelText("Phone number")
    await waitFor(() => expect(phone).toHaveValue("0803 456 7890"))
    await user.clear(phone)
    await user.type(phone, "08098765432")
    await user.click(screen.getByRole("button", { name: "Save changes" }))
    expect(await screen.findByText("This number is already in use.")).toBeInTheDocument()
  })
})

describe("security (FR-25)", () => {
  async function fillPassword(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText("Current password"), "old-password1")
    await user.type(screen.getByLabelText("New password"), "brand-new-pass2")
    await user.type(screen.getByLabelText("Confirm new password"), "brand-new-pass2")
    await user.click(screen.getByRole("button", { name: "Change password" }))
  }

  it("shows a wrong current password on its field", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({ "PUT /auth/password": fail(401, "INVALID_PASSWORD") })
    renderRoutes(ROUTES, "/settings/security")
    await fillPassword(user)
    expect(await screen.findByText("That password isn't right.")).toBeInTheDocument()
    expect(calls(fetchMock, "POST", "/auth/refresh")).toHaveLength(0)
  })

  it("keeps the session on a fresh token after changing the password", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({
      "PUT /auth/password": new Response(null, { status: 204 }),
      "POST /auth/refresh": ok({ access_token: "fresh-jwt", token_type: "bearer", expires_in: 900 }),
    })
    renderRoutes(ROUTES, "/settings/security")
    // The FR-01 checklist is live under the new password.
    expect(await screen.findByRole("list", { name: "Password requirements" })).toBeInTheDocument()
    await fillPassword(user)

    await waitFor(() =>
      expect(toastMessages()).toContain("Password changed. You've been signed out on your other devices."),
    )
    expect(bodyOf(calls(fetchMock, "PUT", "/auth/password")[0])).toEqual({
      current_password: "old-password1",
      new_password: "brand-new-pass2",
      confirm_password: "brand-new-pass2",
    })
    expect(getAccessToken()).toBe("fresh-jwt")
  })
})

describe("notification preferences (FR-24)", () => {
  const log = ok({
    items: [makeNotificationLogItem(), makeNotificationLogItem({ id: "n2", status: "suppressed", type_label: "Monthly summary" })],
    next_cursor: "c2",
  })

  it("locks mandatory notifications and marks channels that aren't available", async () => {
    serve({ "GET /me/notification-preferences": ok(makePreferences()), "GET /me/notifications": log })
    renderRoutes(ROUTES, "/settings/notifications")

    const locked = await screen.findByRole("switch", { name: "Security alerts Email" })
    expect(locked).toBeDisabled()
    expect(locked).toBeChecked()
    expect(locked).toHaveAccessibleDescription("Changes and alerts about account security.")
    expect(screen.getAllByText("Not available yet")).toHaveLength(1)
    expect(
      screen.getByText("These settings only change which notifications you get. They never change how or when your money moves."),
    ).toBeInTheDocument()
  })

  it("saves a switch on its own with one PUT and announces it", async () => {
    const user = userEvent.setup()
    const saved = makePreferences()
    saved.groups[1].items[0].channels.email = { enabled: false, locked: false, available: true }
    const fetchMock = serve({
      "GET /me/notification-preferences": ok(makePreferences()),
      "PUT /me/notification-preferences": ok(saved),
      "GET /me/notifications": log,
    })
    renderRoutes(ROUTES, "/settings/notifications")

    const toggle = await screen.findByRole("switch", { name: "Salary received Email" })
    await user.click(toggle)
    expect(toggle).not.toBeChecked()
    expect(await screen.findByText("Saved")).toBeInTheDocument()
    const puts = calls(fetchMock, "PUT", "/me/notification-preferences")
    expect(puts).toHaveLength(1)
    expect(bodyOf(puts[0])).toEqual({ updates: [{ type: "salary_received", channel: "email", enabled: false }] })
  })

  it("sends nothing when a switch is flipped back within the delay", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({ "GET /me/notification-preferences": ok(makePreferences()), "GET /me/notifications": log })
    renderRoutes(ROUTES, "/settings/notifications")
    const toggle = await screen.findByRole("switch", { name: "Salary received Email" })
    await user.click(toggle)
    await user.click(toggle)
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(calls(fetchMock, "PUT", "/me/notification-preferences")).toHaveLength(0)
    expect(toggle).toBeChecked()
  })

  it("puts the switch back when saving fails", async () => {
    const user = userEvent.setup()
    serve({
      "GET /me/notification-preferences": ok(makePreferences()),
      "PUT /me/notification-preferences": fail(422, "NOTIFICATION_MANDATORY", "This notification cannot be turned off."),
      "GET /me/notifications": log,
    })
    renderRoutes(ROUTES, "/settings/notifications")
    const toggle = await screen.findByRole("switch", { name: "Salary received Email" })
    await user.click(toggle)
    await waitFor(() => expect(toggle).toBeChecked())
    expect(toastMessages().some((message) => message.includes("This notification cannot be turned off."))).toBe(true)
  })

  it("lists recent notifications with their status and loads more", async () => {
    const user = userEvent.setup()
    serve({
      "GET /me/notification-preferences": ok(makePreferences()),
      "GET /me/notifications": [log, ok({ items: [makeNotificationLogItem({ id: "n3", type_label: "Split completed", status: "failed" })], next_cursor: null })],
    })
    renderRoutes(ROUTES, "/settings/notifications")
    const list = await screen.findByRole("list", { name: "Recent notifications" })
    expect(within(list).getByText("Sent")).toBeInTheDocument()
    expect(within(list).getByText("Turned off")).toBeInTheDocument()
    expect(within(list).getAllByText(/WAT/)).toHaveLength(2)
    await user.click(screen.getByRole("button", { name: "Load more" }))
    expect(await within(list).findByText("Split completed")).toBeInTheDocument()
    expect(within(list).getByText("Failed")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
  })
})

describe("unsubscribe link (FR-24)", () => {
  it("asks first and only turns emails off when the button is pressed", async () => {
    const user = userEvent.setup()
    clearAccessToken()
    const fetchMock = serveApi({
      "GET /notifications/unsubscribe": ok({ type_label: "Monthly summary", channel: "email", enabled: true }),
      "POST /notifications/unsubscribe": ok({ type_label: "Monthly summary", enabled: false }),
    })
    renderRoutes(ROUTES, "/notifications/unsubscribe?token=abc")

    expect(await screen.findByRole("heading", { name: "Stop Monthly summary emails?" })).toBeInTheDocument()
    expect(calls(fetchMock, "POST", "/notifications/unsubscribe")).toHaveLength(0)
    await user.click(screen.getByRole("button", { name: "Stop Monthly summary emails" }))

    expect(await screen.findByText(/You won.t get Monthly summary emails any more/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings/notifications")
    expect(new URL(String(calls(fetchMock, "POST", "/notifications/unsubscribe")[0][0])).searchParams.get("token")).toBe("abc")
  })

  it("explains an invalid link", async () => {
    clearAccessToken()
    serveApi({ "GET /notifications/unsubscribe": fail(400, "UNSUBSCRIBE_LINK_INVALID") })
    renderRoutes(ROUTES, "/notifications/unsubscribe?token=bad")
    expect(await screen.findByText("This link isn't valid. Sign in to manage your notifications.")).toBeInTheDocument()
  })
})

describe("salary account settings (FR-25)", () => {
  it("confirms a new salary day with its impact, then shows the expected dates", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({
      "GET /me/salary-schedule": ok({ ...makeSchedule({ expected_salary_day: 28 }), impact_note: "This month's split moves too." }),
      "PUT /me/salary-schedule": ok(
        makeSchedule({ expected_salary_day: 15, next_expected_salary_date: "2027-01-15", next_expected_split_date: "2027-01-15" }),
      ),
    })
    renderRoutes(ROUTES, "/settings/salary-account")

    const select = await screen.findByLabelText("Expected salary day")
    await waitFor(() => expect(select).toHaveValue("28"))
    await user.selectOptions(select, "15")
    await user.click(screen.getByRole("button", { name: "Save salary day" }))

    const dialog = await screen.findByRole("dialog", { name: "Change your salary day?" })
    expect(within(dialog).getByText("28th")).toBeInTheDocument()
    expect(within(dialog).getByText("15th")).toBeInTheDocument()
    expect(within(dialog).getByText("This month's split moves too.")).toBeInTheDocument()
    expect(calls(fetchMock, "PUT", "/me/salary-schedule")).toHaveLength(0)

    await user.click(within(dialog).getByRole("button", { name: "Change salary day" }))
    const done = await screen.findByRole("dialog", { name: "Salary day changed" })
    expect(within(done).getByText("Expected next salary")).toBeInTheDocument()
    expect(within(done).getAllByText(formatDate("2027-01-15"))).toHaveLength(2)
    expect(bodyOf(calls(fetchMock, "PUT", "/me/salary-schedule")[0])).toEqual({ expected_salary_day: 15 })
  })
})

describe("close account (FR-25)", () => {
  it("shows blockers with links and keeps the flow disabled", async () => {
    serve({
      "GET /me/closure": ok(
        makeClosure({
          can_close_now: false,
          blockers: [{ code: "SPLIT_IN_PROGRESS", message: "A split is still running.", link: { kind: "splits" } }],
        }),
      ),
    })
    renderRoutes(ROUTES, "/settings/close-account")
    expect(await screen.findByText("A split is still running.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Go there" })).toHaveAttribute("href", "/splits")
    expect(screen.getByRole("button", { name: "Close my account" })).toBeDisabled()
  })

  it("explains money that support must pay out", async () => {
    serve({
      "GET /me/closure": ok(
        makeClosure({
          requires_support: true,
          balances: { salary_account_minor: 500_000, wallets_total_minor: 250_000, wallets: [{ id: "w1", name: "Rent", balance_minor: 250_000 }] },
        }),
      ),
    })
    renderRoutes(ROUTES, "/settings/close-account")
    expect(await screen.findByText(/You still have ₦7,500.00 in PaySplit/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Request account closure" })).toBeInTheDocument()
  })

  it("closes after CLOSE and step-up, with one Idempotency-Key, then signs out", async () => {
    const user = userEvent.setup()
    const fetchMock = serve({
      "GET /me/closure": ok(makeClosure()),
      "POST /me/closure": [fail(403, "STEP_UP_REQUIRED"), ok({ state: "closed" })],
      "POST /auth/step-up": ok({ step_up_token: "tok", expires_in: 300 }),
    })
    const { router } = renderRoutes(ROUTES, "/settings/close-account")

    expect(await screen.findByText("You'll be signed out everywhere.")).toBeInTheDocument()
    expect(screen.getByText("We keep transaction records for six years, as the law requires.")).toBeInTheDocument()
    const button = screen.getByRole("button", { name: "Close my account" })
    await user.selectOptions(screen.getByLabelText("Why are you closing your account?"), "privacy")
    await user.type(screen.getByLabelText("Type CLOSE to confirm"), "CLOS")
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText("Type CLOSE to confirm"), "E")
    expect(button).toBeEnabled()
    await user.click(button)
    await confirmPassword(user)

    await waitFor(() => expect(router.state.location.pathname).toBe("/account-closed"))
    expect(getAccessToken()).toBeNull()
    const posts = calls(fetchMock, "POST", "/me/closure")
    expect(posts).toHaveLength(2)
    expect(bodyOf(posts[1])).toEqual({ reason_code: "privacy", confirm_text: "CLOSE" })
    expect(headerOf(posts[0], "Idempotency-Key")).toBeTruthy()
    expect(headerOf(posts[1], "Idempotency-Key")).toBe(headerOf(posts[0], "Idempotency-Key"))
    expect(headerOf(posts[1], "X-Step-Up-Token")).toBe("tok")
  })

  it("shows a pending request and cancels it through step-up", async () => {
    const user = userEvent.setup()
    const closing = makeClosure({
      state: "closing",
      request: { id: "r1", status: "pending", requested_at: "2026-12-10T09:00:00Z", reason_code: "privacy" },
    })
    const fetchMock = serve({
      "GET /me/closure": [ok(closing), ok(makeClosure())],
      "DELETE /me/closure": [fail(403, "STEP_UP_REQUIRED"), new Response(null, { status: 204 })],
      "POST /auth/step-up": ok({ step_up_token: "tok", expires_in: 300 }),
    })
    renderRoutes(ROUTES, "/settings/close-account")

    expect(await screen.findByText("Account closure requested")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Cancel closure request" }))
    await confirmPassword(user)
    await waitFor(() => expect(toastMessages()).toContain("Closure request cancelled. Your account is open as normal."))
    expect(calls(fetchMock, "DELETE", "/me/closure")).toHaveLength(2)
  })
})
