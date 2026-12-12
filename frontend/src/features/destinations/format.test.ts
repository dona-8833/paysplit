import { describe, expect, it } from "vitest"

import { barPercent, formatCreatedDate, ruleLink, walletStyle } from "./format"
import { categoryLabel } from "./types"

describe("destination formatting", () => {
  it("formats dates as in the design", () => {
    expect(formatCreatedDate("2026-12-23")).toBe("Dec 23 2026")
  })

  it("caps the bar but not the label", () => {
    expect(barPercent(130)).toBe(100)
    expect(barPercent(42.6)).toBe(43)
    expect(barPercent(null)).toBeNull()
  })

  it("colours a wallet by its accent, or by category until one is chosen", () => {
    expect(walletStyle({ category: "travel" }).icon).toContain("wallet-vacation")
    expect(walletStyle({ category: "education" }).icon).toContain("wallet-investment")
    expect(walletStyle({ category: "travel", accent_color: "orange" })).toMatchObject({ tint: "#ffede8", icon: expect.stringContaining("wallet-emergency") })
    expect(walletStyle({ category: "rent", accent_color: null })).toEqual({ tint: "#eaf6ff", tile: "#33a7f5", icon: null })
    expect(categoryLabel("emergency")).toBe("Emergency")
    expect(categoryLabel("utilities", "beneficiary")).toBe("Utilities")
  })

  it("reconfigures an existing rule instead of creating another", () => {
    expect(ruleLink("wallet", "w1", null)).toBe("/split-rules?create=wallet:w1")
    expect(ruleLink("wallet", "w1", { id: "r9" })).toBe("/split-rules?edit=r9")
  })
})
