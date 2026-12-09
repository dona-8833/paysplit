import { createElement, type ReactElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router"
import { describe, expect, it } from "vitest"

import { onboardingPercent } from "@/lib/onboarding-progress"
import { OverviewCards } from "./components/OverviewCards"
import { RecentActivity } from "./components/RecentActivity"
import { WalletsPanel } from "./components/WalletsPanel"
import { DashboardPage } from "./DashboardPage"
import { POPULATED_DASHBOARD } from "./data"

const render = (element: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, null, element))

describe("dashboard", () => {
  it("shows the onboarding call to action and empty states for a new account", () => {
    const markup = render(createElement(DashboardPage))

    expect(markup).toContain("Complete Onboarding")
    expect(markup).toContain("₦0.00")
    expect(markup).toContain("No set rule")
    expect(markup).toContain("No activity yet")
    expect(markup).toContain("No wallet yet")
  })

  it("shows balances, activity and wallets once set up", () => {
    const overview = render(createElement(OverviewCards, { data: POPULATED_DASHBOARD }))
    expect(overview).toContain("₦850,000")
    expect(overview).toContain("6 Split running")
    expect(overview).toContain("72% of Salary")

    const activity = render(createElement(RecentActivity, { activities: POPULATED_DASHBOARD.activities, total: 7 }))
    expect(activity).toContain("-₦850,000")
    expect(activity).toContain("+₦150,000")
    expect(activity).toContain("Showing 2 of 7 activity entries")

    const wallets = render(createElement(WalletsPanel, { wallets: POPULATED_DASHBOARD.walletList }))
    expect(wallets).toContain("Emergency Buffer")
    expect(wallets).toContain("/images/dashboard/wallet-investment.svg")
  })

  it("reports onboarding progress as in the design", () => {
    expect(onboardingPercent({ signup: true, kyc: false, setup: false })).toBe(34)
    expect(onboardingPercent({ signup: true, kyc: true, setup: false })).toBe(67)
    expect(onboardingPercent({ signup: true, kyc: true, setup: true })).toBe(100)
  })
})
