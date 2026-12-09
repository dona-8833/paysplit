import { describe, expect, it } from "vitest"

import {
  formatCreatedDate,
  formatModifiedDate,
  formatNextSplit,
  formatRuleValue,
  maskAccountNumber,
  walletStyle,
} from "./format"
import { goalPercent, INITIAL_WALLETS, walletBalance } from "./data"
import { slugify } from "./store"

describe("destination formatting", () => {
  it("formats dates as in the design", () => {
    expect(formatCreatedDate("2026-12-23")).toBe("Dec 23 2026")
    expect(formatModifiedDate("2025-11-21")).toBe("Nov, 21 2025")
    expect(formatNextSplit("2025-11-25")).toBe("Nov 25th")
  })

  it("formats rule values and masks account numbers", () => {
    expect(formatRuleValue({ method: "percentage", value: 20, lastModified: "2025-11-21" })).toBe("20%")
    expect(formatRuleValue({ method: "fixed", value: 75_000, lastModified: "2025-11-21" })).toBe("₦75,000")
    expect(maskAccountNumber("1029384857")).toBe("*****4857")
  })

  it("picks tile artwork by category", () => {
    expect(walletStyle({ accent: "Green", category: "Vacation" }).icon).toContain("wallet-vacation")
    expect(walletStyle({ accent: "Blue", category: "Education" }).icon).toContain("wallet-investment")
  })
})

describe("wallet figures", () => {
  it("derives balance and goal progress", () => {
    const [trip, emergency, wealth] = INITIAL_WALLETS
    expect(walletBalance(trip)).toBe(450_000)
    expect([goalPercent(trip), goalPercent(emergency), goalPercent(wealth)]).toEqual([30, 75, 90])
    expect(goalPercent({ ...trip, target: null })).toBeNull()
  })

  it("makes unique ids from names", () => {
    expect(slugify("Dec Trip Fund", [])).toBe("dec-trip-fund")
    expect(slugify("Dec Trip Fund!", ["dec-trip-fund"])).toBe("dec-trip-fund-2")
  })
})
