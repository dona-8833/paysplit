import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, describe, expect, it } from "vitest"

import { withQueryClient } from "@/test/render"

import { BeneficiaryDetailPage } from "./BeneficiaryDetailPage"
import { INITIAL_WALLETS } from "./data"
import { DestinationsPage } from "./DestinationsPage"
import { moveToSalary, removeBeneficiary, resetDestinations, saveWallet } from "./store"
import { WalletDetailPage } from "./WalletDetailPage"

function render(url: string) {
  return renderToStaticMarkup(
    withQueryClient(
      createElement(
      MemoryRouter,
      { initialEntries: [url] },
      createElement(
        Routes,
        null,
        createElement(Route, { path: "/wallet", element: createElement(DestinationsPage) }),
        createElement(Route, { path: "/wallet/:walletId", element: createElement(WalletDetailPage) }),
        createElement(Route, { path: "/wallet/beneficiaries/:beneficiaryId", element: createElement(BeneficiaryDetailPage) }),
      ),
      ),
    ),
  )
}

afterEach(resetDestinations)

describe("destinations", () => {
  it("lists wallets with their goal progress and all wallet activity", () => {
    const markup = render("/wallet")
    expect(markup).toContain("Dec Trip Fund")
    expect(markup).toContain("Target: ₦1,500,000")
    expect(markup).toContain('aria-valuenow="75"')
    expect(markup).toContain("Showing 10 of 2,045 activity entries")
  })

  it("filters beneficiaries by status", () => {
    expect(render("/wallet?tab=beneficiaries")).toContain("Showing 7 of 7 activity entries")
    const paused = render("/wallet?tab=beneficiaries&type=paused")
    expect(paused).toContain("Showing 2 of 2 activity entries")
    expect(paused).not.toContain("Funke Adebayo")
  })

  it("shows a wallet's balances and updates after moving funds", () => {
    expect(render("/wallet/dec-trip-fund")).toContain("₦450,000")
    moveToSalary("dec-trip-fund", 50_000)
    const markup = render("/wallet/dec-trip-fund")
    expect(markup).toContain("₦400,000")
    expect(markup).toContain("₦1,050,000")
  })

  it("adds new wallets to the list", () => {
    saveWallet({ ...INITIAL_WALLETS[0], id: "school-fees", name: "School Fees", target: null })
    const markup = render("/wallet")
    expect(markup).toContain("School Fees")
    expect(markup).toContain("No target amount")
  })

  it("shows a beneficiary's account details and transfers", () => {
    const markup = render("/wallet/beneficiaries/funke-adebayo")
    expect(markup).toContain("1029384857")
    expect(markup).toContain("Zenith Bank PLC")
    expect(markup).toContain("Transfer to Funke Adebayo")
    removeBeneficiary("funke-adebayo")
    expect(render("/wallet?tab=beneficiaries")).not.toContain("Funke Adebayo")
  })
})
