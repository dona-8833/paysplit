import { isValidElement } from "react"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { RequireAuth } from "@/app/guards/RequireAuth"
import { router } from "@/app/router"
import { AppShell } from "@/components/layout/AppShell"
import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeEmptySummary, makeSummary } from "@/test/fixtures/dashboard"
import { ALLOWED, makeOnboarding, withStep } from "@/test/fixtures/onboarding"
import { makeSalaryAccount } from "@/test/fixtures/salary-account"
import { apiErrorBody, jsonResponse, mockApi, renderRoute } from "@/test/render"

import { DashboardPage } from "./DashboardPage"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

function renderDashboard() {
  setAccessToken("jwt")
  return renderRoute("/dashboard", <DashboardPage />)
}

describe("dashboard onboarding card", () => {
  it("shows the Complete Onboarding banner while onboarding is incomplete", async () => {
    mockApi({ "/me/onboarding": [200, makeOnboarding()] })
    renderDashboard()

    const card = (await screen.findByRole("heading", { name: "Complete Onboarding" })).closest("section")!
    expect(card).toHaveAttribute("aria-live", "polite")
    expect(card).toHaveTextContent("Verify your account to unlock splitting and get a dedicated account number")
    expect(within(card).getByRole("button", { name: "Complete Onboarding" })).toHaveAttribute("aria-haspopup", "dialog")
  })

  it("shows the three onboarding stages from the server's steps", async () => {
    mockApi({ "/me/onboarding": [200, makeOnboarding()] })
    renderDashboard()

    await userEvent.click(await screen.findByRole("button", { name: "Complete Onboarding" }))
    const dialog = await screen.findByRole("dialog")
    const stages = within(dialog)
      .getAllByRole("listitem")
      .filter((item) => item.parentElement?.tagName === "OL")
    expect(stages.map((stage) => within(stage).getAllByRole("heading")[0].textContent)).toEqual([
      "Signup Account",
      "Complete KYC",
      "Setup Checklist",
    ])
    expect(within(dialog).getByRole("img", { name: "34% complete" })).toBeInTheDocument()

    expect(stages[0]).toHaveTextContent("Done")
    expect(within(stages[0]).queryByRole("link")).not.toBeInTheDocument()
    // Profile is done, so KYC is under way.
    expect(within(stages[1]).getByRole("link", { name: "Continue: Complete KYC" })).toHaveAttribute("href", "/kyc")
    // The setup stage lists its server steps; the salary date can be set while the rest waits on KYC.
    const items = within(within(stages[2]).getByRole("list", { name: "Setup Checklist steps" })).getAllByRole(
      "listitem",
    )
    expect(items.map((item) => within(item).getByRole("heading").textContent)).toEqual([
      "Add salary source",
      "Salary date",
      "Set your first rule",
    ])
    expect(items[0]).toHaveTextContent("Locked")
    expect(items[0]).toHaveTextContent("Verify your identity to unlock this.")
    expect(within(items[1]).getByRole("link", { name: "Start: Salary date" })).toHaveAttribute("href", "/setup")
    expect(items[2]).toHaveTextContent("Locked")
  })

  it("shows the salary account being created, polls, then unlocks the first rule", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const approved = makeOnboarding({
      kyc_status: "approved",
      capabilities: { request_salary_account: ALLOWED },
    })
    const creating = withStep(withStep(approved, "identity", { status: "complete" }), "liveness", {
      status: "complete",
    })
    let ready = false
    const fetchMock = mockApi({
      "/me/onboarding": () =>
        jsonResponse(
          200,
          ready
            ? withStep(withStep(creating, "salary_account", { status: "complete" }), "first_rule", {
                status: "action_required",
              })
            : withStep(creating, "salary_account", { status: "in_progress" }),
        ),
      "/salary-account": () =>
        jsonResponse(200, ready ? makeSalaryAccount() : makeSalaryAccount({ status: "pending", account_number: null })),
    })
    renderDashboard()
    await userEvent.click(await screen.findByRole("button", { name: "Complete Onboarding" }))
    const status = await screen.findByRole("status", { name: "" })
    expect(status).toHaveTextContent("Creating your salary account…")
    expect(status.closest("[aria-live]")).toHaveAttribute("aria-live", "polite")

    const onboardingCalls = () =>
      fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/me/onboarding")).length
    const before = onboardingCalls()
    ready = true
    await vi.advanceTimersByTimeAsync(10_000)
    expect(onboardingCalls()).toBeGreaterThan(before)

    const firstRule = await screen.findByRole("link", {
      name: "Start: Set your first rule",
    })
    expect(firstRule).toHaveAttribute("href", "/split-rules?create=new")
    expect(screen.queryByText("Creating your salary account…")).not.toBeInTheDocument()

    // Polling stops once the account is active.
    const settled = onboardingCalls()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(onboardingCalls()).toBe(settled)
    vi.useRealTimers()
  })

  it("shows a failed salary account's message and next action in the checklist", async () => {
    const approved = makeOnboarding({
      kyc_status: "approved",
      capabilities: { request_salary_account: ALLOWED },
    })
    const onboarding = withStep(approved, "salary_account", {
      status: "failed",
    })
    mockApi({
      "/me/onboarding": [200, onboarding],
      "/salary-account": [
        200,
        makeSalaryAccount({
          status: "failed",
          account_number: null,
          next_action: {
            code: "COMPLETE_PROFILE",
            message: "Add your phone number to finish creating your account.",
          },
        }),
      ],
    })
    renderDashboard()
    await userEvent.click(await screen.findByRole("button", { name: "Complete Onboarding" }))
    const dialog = await screen.findByRole("dialog")
    expect(
      await within(dialog).findByText("Add your phone number to finish creating your account."),
    ).toBeInTheDocument()
    // Approved: the verification card and its tag are gone.
    expect(within(dialog).queryByText("Identity verification")).not.toBeInTheDocument()
    expect(screen.queryByText(/Identity verification:/)).not.toBeInTheDocument()
    expect(within(dialog).getByRole("link", { name: "Complete profile" })).toHaveAttribute("href", "/kyc/profile")
  })

  it("shows a skeleton while loading, then a retry when loading fails", async () => {
    let fail = true
    mockApi({
      "/me/onboarding": () =>
        fail ? jsonResponse(403, apiErrorBody("FORBIDDEN", "Not allowed")) : jsonResponse(200, makeOnboarding()),
    })
    renderDashboard()

    expect(screen.getByRole("heading", { name: "Loading your onboarding progress" })).toBeInTheDocument()
    const failed = await screen.findByText("We couldn't load your onboarding progress.")

    fail = false
    await userEvent.click(within(failed.closest("section")!).getByRole("button", { name: "Try again" }))
    expect(await screen.findByRole("button", { name: "Complete Onboarding" })).toBeInTheDocument()
  })

  it("hides the card once onboarding is complete", async () => {
    mockApi({ "/me/onboarding": [200, makeOnboarding({ is_complete: true, next_step: null, completed_count: 6 })] })
    renderDashboard()

    expect(await screen.findByText("You're all set. Split updates will appear here.")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Complete Onboarding" })).not.toBeInTheDocument()
  })

  it("shows empty states instead of placeholder figures", async () => {
    mockApi({ "/me/onboarding": [200, makeOnboarding()], "/dashboard/summary": [200, makeEmptySummary()] })
    renderDashboard()

    // No account yet: the state and how to unlock it, not a balance.
    expect(await screen.findByText("Salary account is locked")).toBeInTheDocument()
    expect(screen.getByText("Verify your identity to set up your salary account.")).toBeInTheDocument()
    expect(screen.getByText("Available once your salary account is active")).toBeInTheDocument()
    expect(screen.getByText("No activity yet")).toBeInTheDocument()
    expect(screen.getByText("No wallet yet")).toBeInTheDocument()
    expect(screen.getByText("No splits yet")).toBeInTheDocument()
    expect(screen.getByText("No money movements yet")).toBeInTheDocument()
    // The salary account card and Run Now both point to identity verification.
    const unlocks = screen.getAllByRole("link", { name: "How to unlock" })
    expect(unlocks.map((link) => link.getAttribute("href"))).toEqual(["/kyc/identity", "/kyc/identity"])
  })
})

describe("dashboard summary (FR-21)", () => {
  function renderWithSummary(summary = makeSummary(), entry = "/dashboard") {
    setAccessToken("jwt")
    const fetchMock = mockApi({
      "/me/onboarding": [200, makeOnboarding({ is_complete: true, next_step: null, capabilities: { run_split_now: ALLOWED, view_salary_account: ALLOWED } })],
      "/dashboard/summary": [200, summary],
    })
    return { fetchMock, ...renderRoute("/dashboard", <DashboardPage />, entry) }
  }

  it("labels every period figure with its period and keeps pending money out of success totals", async () => {
    renderWithSummary()
    const overview = await screen.findByRole("region", { name: "Account overview" })
    expect(within(overview).getAllByText("This month · 1–11 Dec 2026")[0]).toBeInTheDocument()
    expect(overview).toHaveTextContent("Salary received")
    expect(overview).toHaveTextContent("₦850,000.00")
    expect(overview).toHaveTextContent("1 payment")
    expect(overview).toHaveTextContent("₦50,000.00 being confirmed")
    expect(overview).toHaveTextContent("Moved back from wallets: ₦10,000.00")
    expect(overview).toHaveTextContent("Returned transfers: ₦5,000.00")
    expect(overview).toHaveTextContent("Wallets ₦400,000.00 · Beneficiaries ₦100,000.00")
    expect(overview).toHaveTextContent("₦25,000.00 on its way to beneficiaries")
    // Total allocated is the successful figure only.
    expect(overview).toHaveTextContent("₦500,000.00")
  })

  it("shows the salary account with copy, share, test badge and unsplit amount", async () => {
    renderWithSummary()
    const account = (await screen.findByRole("heading", { name: /In your salary account/ })).closest("section")!
    expect(account).toHaveTextContent("₦300,000.00")
    expect(account).toHaveTextContent("of which not yet split: ₦120,000.00")
    expect(within(account).getByText("Test account")).toBeInTheDocument()
    expect(within(account).getByRole("button", { name: "Copy account number" })).toBeInTheDocument()
    expect(within(account).getByRole("button", { name: "Share account details" })).toBeInTheDocument()
  })

  it("marks dates as expected estimates, warns on awaited salary and offers Run Now", async () => {
    renderWithSummary()
    const status = (await screen.findByRole("heading", { name: "Salary and splits" })).closest("section")!
    expect(status).toHaveTextContent("Expected next salary")
    expect(status).toHaveTextContent("Expected next split")
    expect(within(status).getAllByRole("button", { name: /^Estimate:/ })).toHaveLength(2)
    expect(status).toHaveTextContent("hasn't arrived yet")
    expect(status).toHaveTextContent("₦120,000.00 ready to split")
    expect(within(status).getByRole("button", { name: "Run Now" })).not.toHaveAttribute("aria-disabled")
  })

  it("hides Run Now when there is nothing to split, and explains other reasons", async () => {
    const { unmount } = renderWithSummary(makeSummary({ run_now: { allowed: false, reason_code: "NO_UNALLOCATED_FUNDS", message: null, unallocated_minor: 0 } }))
    await screen.findByRole("heading", { name: "Salary and splits" })
    expect(screen.queryByRole("button", { name: "Run Now" })).not.toBeInTheDocument()
    unmount()

    renderWithSummary(makeSummary({ run_now: { allowed: false, reason_code: "SPLIT_IN_PROGRESS", message: "A split is already running.", unallocated_minor: 0 } }))
    const button = await screen.findByRole("button", { name: "Run Now" })
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText("A split is already running.")).toBeInTheDocument()
  })

  it("lists attention items with links and warning style", async () => {
    renderWithSummary()
    const list = (await screen.findByRole("heading", { name: "Needs your attention" })).closest("section")!
    const items = within(list).getAllByRole("listitem")
    expect(items[0]).toHaveTextContent("Warning: Your November salary hasn't arrived yet.")
    expect(within(items[1]).getByRole("link", { name: "View transfers" })).toHaveAttribute(
      "href",
      "/transactions?type=beneficiary_transfer&status=failed",
    )
  })

  it("shows the last split, wallets and recent activity with links", async () => {
    renderWithSummary()
    const partition = (await screen.findByRole("heading", { name: "Last split" })).closest("section")!
    expect(within(partition).getByRole("link", { name: /View split/ })).toHaveAttribute("href", expect.stringMatching(/^\/splits\/executions\//))
    const wallets = screen.getByRole("heading", { name: "Wallets" }).closest("section")!
    expect(within(wallets).getByRole("link", { name: /Rent/ })).toHaveAttribute("href", "/wallet/w1")
    expect(within(wallets).getByRole("progressbar", { name: "Rent: 50% of target" })).toBeInTheDocument()
    const activity = screen.getByRole("heading", { name: /Recent activity/ }).closest("section")!
    expect(within(activity).getByRole("link", { name: "View all" })).toHaveAttribute("href", "/transactions")
    expect(within(activity).getByRole("link", { name: /Salary from Acme Ltd/ })).toHaveAttribute("href", "/transactions/t1")
    // The chart has a table for screen readers.
    expect(screen.getByRole("table", { name: "Monthly cash flow" })).toBeInTheDocument()
  })

  it("keeps the period in the URL and asks the server for it", async () => {
    const { fetchMock } = renderWithSummary(makeSummary(), "/dashboard?period=last_month")
    await screen.findByRole("region", { name: "Account overview" })
    const summaryCalls = () => fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => url.includes("/dashboard/summary"))
    expect(summaryCalls()[0]).toContain("period=last_month")
    expect(screen.getByLabelText("Period")).toHaveValue("last_month")

    await userEvent.selectOptions(screen.getByLabelText("Period"), "custom")
    // A custom range isn't sent until both dates are chosen.
    const before = summaryCalls().length
    expect(screen.getByLabelText("From")).toBeInTheDocument()
    expect(summaryCalls()).toHaveLength(before)
  })

  it("shows an inline retry per section when the summary fails", async () => {
    let fail = true
    setAccessToken("jwt")
    mockApi({
      "/me/onboarding": [200, makeOnboarding({ is_complete: true, next_step: null })],
      "/dashboard/summary": () => (fail ? jsonResponse(500, apiErrorBody("SERVER", "Down")) : jsonResponse(200, makeSummary())),
    })
    renderRoute("/dashboard", <DashboardPage />)
    expect(await screen.findByText("We couldn't load your totals.")).toBeInTheDocument()
    expect(screen.getByText("We couldn't load your wallets.")).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getAllByRole("button", { name: "Try again" })[0])
    expect(await screen.findByRole("region", { name: "Account overview" })).toBeInTheDocument()
  })
})

describe("signed-in routes", () => {
  it("are all behind the sign-in and verified-email guards", () => {
    // The app shell is the top-level route rendering AppShell (the others are public or admin pages).
    const shell = router.routes[0].children!.find(
      (route) => isValidElement(route.element) && route.element.type === AppShell,
    )!
    const guarded = shell.children![0]
    expect(isValidElement(guarded.element) && guarded.element.type).toBe(RequireAuth)
    expect(shell.children).toHaveLength(1)
    expect(guarded.children!.map((route) => route.path)).toEqual(
      expect.arrayContaining([
        "/dashboard",
        "/kyc",
        "/setup",
        "/transactions",
        "/wallet",
        "/split-rules",
        "/settings",
        "/salary-account",
      ]),
    )
  })

  it("puts every admin page except the sign-in flow behind the lazily loaded admin guard", () => {
    const top = router.routes[0].children!
    const publicAdmin = top.filter((route) => route.path?.startsWith("/admin")).map((route) => route.path)
    expect(publicAdmin).toEqual([
      "/admin/login",
      "/admin/sign-in",
      "/admin/forgot-password",
      "/admin/reset-password",
      "/admin/accept-invite",
    ])
    const guard = top.find((route) => route.children?.some((child) => child.path === "/admin"))!
    // The guard (RequireAdmin) is a lazy chunk, so the route element is its Suspense boundary.
    expect(isValidElement(guard.element)).toBe(true)
    expect(guard.path).toBeUndefined()
    expect(guard.children![0].children!.map((route) => route.path ?? "index")).toEqual([
      "index",
      "users",
      "users/:userId",
      "users/:userId/executions/:executionId",
      "salary-payments",
      "salary-payments/:paymentId",
      "payins",
      "payins/new",
      "payins/:runId",
      "settings",
    ])
  })
})
