import { isValidElement } from "react"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { RequireAuth } from "@/app/guards/RequireAuth"
import { router } from "@/app/router"
import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { POPULATED_DASHBOARD } from "@/test/fixtures/dashboard"
import { ALLOWED, makeOnboarding, withStep } from "@/test/fixtures/onboarding"
import { makeSalaryAccount } from "@/test/fixtures/salary-account"
import { apiErrorBody, jsonResponse, mockApi, renderRoute } from "@/test/render"

import { OverviewCards } from "./components/OverviewCards"
import { RecentActivity } from "./components/RecentActivity"
import { WalletsPanel } from "./components/WalletsPanel"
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
    expect(await screen.findByText("We couldn't load your onboarding progress.")).toBeInTheDocument()

    fail = false
    await userEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByRole("button", { name: "Complete Onboarding" })).toBeInTheDocument()
  })

  it("hides the card once onboarding is complete", async () => {
    mockApi({ "/me/onboarding": [200, makeOnboarding({ is_complete: true, next_step: null, completed_count: 6 })] })
    renderDashboard()

    expect(await screen.findByText("You're all set. Split updates will appear here.")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Complete Onboarding" })).not.toBeInTheDocument()
  })

  it("shows empty states instead of placeholder figures", async () => {
    mockApi({ "/me/onboarding": [200, makeOnboarding()] })
    renderDashboard()

    // No account yet: the state and how to unlock it, not a balance.
    expect(await screen.findByText("Salary account is locked")).toBeInTheDocument()
    expect(screen.getByText("Verify your identity to set up your salary account.")).toBeInTheDocument()
    expect(screen.queryByText("₦0.00")).not.toBeInTheDocument()
    expect(screen.getByText("No set rule")).toBeInTheDocument()
    expect(screen.getByText("No activity yet")).toBeInTheDocument()
    expect(screen.getByText("No wallet yet")).toBeInTheDocument()
    expect(screen.queryByText(/from last month/)).not.toBeInTheDocument()
    // The salary account card and Run Now both point to identity verification.
    const unlocks = screen.getAllByRole("link", { name: "How to unlock" })
    expect(unlocks.map((link) => link.getAttribute("href"))).toEqual(["/kyc/identity", "/kyc/identity"])
  })
})

describe("dashboard components with data", () => {
  it("render balances and split figures", async () => {
    setAccessToken("jwt")
    mockApi({
      "/me/onboarding": [200, makeOnboarding({ capabilities: { request_salary_account: ALLOWED, view_salary_account: ALLOWED } })],
      // The balance comes from the salary account (kobo in PaySplit's ledger), not the placeholder data.
      "/salary-account": [200, makeSalaryAccount({ balance_minor: 850_000_00 })],
    })
    renderRoute("/", <OverviewCards data={POPULATED_DASHBOARD} />)
    expect(await screen.findByText(/₦850,000/)).toBeInTheDocument()
    expect(screen.getByText("0123456789 · PaySplit Bank")).toBeInTheDocument()
    expect(screen.getByText("6 Split running")).toBeInTheDocument()
    expect(screen.getByText("72% of Salary")).toBeInTheDocument()
  })

  it("render activity rows and wallets", () => {
    const activity = renderRoute("/", <RecentActivity activities={POPULATED_DASHBOARD.activities} total={7} />)
    expect(activity.container).toHaveTextContent("-₦850,000")
    expect(activity.container).toHaveTextContent("+₦150,000")
    expect(activity.container).toHaveTextContent("Showing 2 of 7 activity entries")
    activity.unmount()

    const wallets = renderRoute("/", <WalletsPanel wallets={POPULATED_DASHBOARD.walletList} />)
    expect(wallets.container).toHaveTextContent("Emergency Buffer")
    expect(wallets.container.querySelector('img[src="/images/dashboard/wallet-investment.svg"]')).not.toBeNull()
  })
})

describe("signed-in routes", () => {
  it("are all behind the sign-in and verified-email guards", () => {
    const shell = router.routes[0].children!.find((route) => route.path !== "/")!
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
})
