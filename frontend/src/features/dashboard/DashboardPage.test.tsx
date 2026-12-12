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
import { makeRule } from "@/test/fixtures/split-rules"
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
    // Only the three stages: the setup stage opens where its next step is, with no sub-list.
    expect(within(stages[2]).getByRole("link", { name: "Start: Setup Checklist" })).toHaveAttribute("href", "/setup")
    expect(within(dialog).queryByRole("list", { name: "Setup Checklist steps" })).not.toBeInTheDocument()
    expect(within(dialog).queryByText("Add salary source")).not.toBeInTheDocument()
  })

  it("watches the salary account being created until it's active", async () => {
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
    await screen.findByRole("button", { name: "Complete Onboarding" })

    const onboardingCalls = () =>
      fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/me/onboarding")).length
    const before = onboardingCalls()
    ready = true
    await vi.advanceTimersByTimeAsync(10_000)
    expect(onboardingCalls()).toBeGreaterThan(before)

    // Polling stops once the account is active.
    const settled = onboardingCalls()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(onboardingCalls()).toBe(settled)
    vi.useRealTimers()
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
    mockApi({
      "/me/onboarding": [200, makeOnboarding()],
      "/dashboard/summary": [200, makeEmptySummary()],
      "/split-rules": [200, []],
    })
    renderDashboard()

    const balance = (await screen.findByRole("heading", { name: "Salary Account Balance" })).closest("section")!
    expect(balance).toHaveTextContent("₦0")
    expect(balance).toHaveTextContent("No salary account yet")
    const overview = screen.getByRole("region", { name: "Account overview" })
    expect(await within(overview).findByText("No set rule")).toBeInTheDocument()
    expect(overview).toHaveTextContent("No wallet created")
    expect(overview).toHaveTextContent("Unavailable")
    expect(screen.getByText("-% Left")).toBeInTheDocument()
    expect(screen.getByText("No activity yet")).toBeInTheDocument()
    expect(screen.getByText("No wallet yet")).toBeInTheDocument()
  })
})

describe("dashboard summary (FR-21)", () => {
  function renderWithSummary(summary = makeSummary(), entry = "/dashboard") {
    setAccessToken("jwt")
    const fetchMock = mockApi({
      "/me/onboarding": [200, makeOnboarding({ is_complete: true, next_step: null, capabilities: { run_split_now: ALLOWED, view_salary_account: ALLOWED } })],
      "/dashboard/summary": [200, summary],
      "/split-rules": [200, [makeRule()]],
    })
    return { fetchMock, ...renderRoute("/dashboard", <DashboardPage />, entry) }
  }

  it("shows the three overview cards from the period's totals", async () => {
    renderWithSummary()
    const overview = await screen.findByRole("region", { name: "Account overview" })
    const cards = within(overview).getAllByRole("link")
    expect(cards[0]).toHaveTextContent("Split Allocation")
    expect(cards[0]).toHaveTextContent("₦500,000")
    expect(await within(cards[0]).findByText("1 Split running")).toBeInTheDocument()
    // 500,000 of an 850,000 salary.
    expect(cards[0]).toHaveTextContent("59% of Salary")
    expect(cards[0]).toHaveAttribute("href", "/splits")
    expect(cards[1]).toHaveTextContent("₦450,000")
    expect(cards[1]).toHaveTextContent("1 Target wallet")
    expect(cards[1]).toHaveAttribute("href", "/wallet")
    expect(cards[2]).toHaveTextContent("Dec 28, 2026")
    // Salary is waiting in the account to be split.
    expect(cards[2]).toHaveTextContent("Available")
  })

  it("shows the salary balance, hideable, with the masked account and its details link", async () => {
    renderWithSummary()
    const balance = (await screen.findByRole("heading", { name: /Salary Account Balance/ })).closest("section")!
    expect(balance).toHaveTextContent("₦300,000")
    expect(balance).toHaveTextContent("*****6789 Ada Obi")
    expect(balance).not.toHaveTextContent("0123456789")
    expect(within(balance).getByText("Test account")).toBeInTheDocument()
    expect(within(balance).getByRole("link", { name: "View Account Details" })).toHaveAttribute("href", "/salary-account")
    await userEvent.click(within(balance).getByRole("button", { name: "Hide balance" }))
    expect(balance).toHaveTextContent("₦*****")
  })

  it("puts what needs attention in the hero notifications, each with its link", async () => {
    renderWithSummary()
    const notifications = await screen.findByRole("region", { name: "Notifications" })
    expect(await within(notifications).findByText("Your November salary hasn't arrived yet.")).toBeInTheDocument()
    expect(within(notifications).getByRole("link", { name: "View" })).toHaveAttribute("href", "/salary-account")
    await userEvent.click(within(notifications).getByRole("button", { name: "Show notification 2 of 3" }))
    expect(within(notifications).getByText("1 transfer failed this week.")).toBeInTheDocument()
  })

  it("shows the salary partition, recent activity and wallets with links", async () => {
    renderWithSummary()
    const partition = (await screen.findByRole("heading", { name: "Salary Partition" })).closest("section")!
    // 850,000 - (400,000 to wallets - 10,000 moved back) - 100,000 to beneficiaries.
    expect(partition).toHaveTextContent("₦390,000")
    expect(partition).toHaveTextContent("₦360,000")
    expect(partition).toHaveTextContent("42% Left")
    expect(within(partition).getByRole("link", { name: "See rules" })).toHaveAttribute("href", "/split-rules")
    expect(within(partition).getByRole("link", { name: /Beneficiaries/ })).toHaveAttribute("href", "/wallet?tab=beneficiaries")

    const activity = screen.getByRole("heading", { name: "Recent Activity & Splits" }).closest("section")!
    expect(within(activity).getByRole("link", { name: "View Full Ledger" })).toHaveAttribute("href", "/transactions")
    expect(within(activity).getByRole("link", { name: /^View .*, / })).toHaveAttribute("href", "/transactions/t1")
    expect(activity).toHaveTextContent("Showing 1 of 1 activity entries")
    await userEvent.click(within(activity).getByRole("radio", { name: "Wallets" }))
    expect(within(activity).getByText("No matching activity")).toBeInTheDocument()
    await userEvent.click(within(activity).getByRole("radio", { name: "All Transactions" }))
    await userEvent.type(within(activity).getByLabelText("Search activity"), "nothing like this")
    expect(within(activity).getByText("No matching activity")).toBeInTheDocument()

    const wallets = screen.getByRole("heading", { name: "Wallets" }).closest("section")!
    expect(within(wallets).getByRole("link", { name: /Rent/ })).toHaveAttribute("href", "/wallet/w1")
    // The chart has a table for screen readers.
    expect(screen.getByRole("table", { name: "Money split each month" })).toBeInTheDocument()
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
