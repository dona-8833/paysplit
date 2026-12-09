import { isValidElement } from "react"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { RequireAuth } from "@/app/guards/RequireAuth"
import { router } from "@/app/router"
import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { POPULATED_DASHBOARD } from "@/test/fixtures/dashboard"
import { makeOnboarding } from "@/test/fixtures/onboarding"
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
    const stages = within(dialog).getAllByRole("listitem")
    expect(stages.map((stage) => within(stage).getByRole("heading").textContent)).toEqual([
      "Signup Account",
      "Complete KYC",
      "Setup Checklist",
    ])
    expect(within(dialog).getByRole("img", { name: "34% complete" })).toBeInTheDocument()

    expect(stages[0]).toHaveTextContent("Done")
    expect(within(stages[0]).queryByRole("link")).not.toBeInTheDocument()
    // Profile is done, so KYC is under way.
    expect(within(stages[1]).getByRole("link", { name: "Continue: Complete KYC" })).toHaveAttribute("href", "/kyc")
    // The salary date can be set now even though the salary account waits on KYC.
    expect(within(stages[2]).getByRole("link", { name: "Start: Setup Checklist" })).toHaveAttribute("href", "/setup")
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

    expect(await screen.findByText("No account number yet")).toBeInTheDocument()
    expect(screen.getByText("₦0.00")).toBeInTheDocument()
    expect(screen.getByText("No set rule")).toBeInTheDocument()
    expect(screen.getByText("No activity yet")).toBeInTheDocument()
    expect(screen.getByText("No wallet yet")).toBeInTheDocument()
    expect(screen.queryByText(/from last month/)).not.toBeInTheDocument()
    await vi.waitFor(() =>
      expect(screen.getByRole("link", { name: "View Account Details" })).toHaveAttribute("aria-disabled", "true"),
    )
  })
})

describe("dashboard components with data", () => {
  it("render balances and split figures", () => {
    mockApi({})
    renderRoute("/", <OverviewCards data={POPULATED_DASHBOARD} />)
    expect(screen.getByText(/₦850,000/)).toBeInTheDocument()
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
