import { describe, expect, it } from "vitest"

import { barPercent, formatCreatedDate, formatRuleValue, ruleLink, walletStyle } from "./format"
import { categoryLabel } from "./types"

describe("destination formatting", () => {
  it("formats dates as in the design", () => {
    expect(formatCreatedDate("2026-12-23")).toBe("Dec 23 2026")
  })

  it("formats rule values from percent or kobo", () => {
    expect(formatRuleValue({ method: "percentage", value: 20 })).toBe("20%")
    expect(formatRuleValue({ method: "fixed", value: 7_500_000 })).toBe("₦75,000.00")
  })

  it("caps the bar but not the label", () => {
    expect(barPercent(130)).toBe(100)
    expect(barPercent(42.6)).toBe(43)
    expect(barPercent(null)).toBeNull()
  })

  it("picks tile artwork and labels by category", () => {
    expect(walletStyle("travel").icon).toContain("wallet-vacation")
    expect(walletStyle("education").icon).toContain("wallet-investment")
    expect(categoryLabel("emergency")).toBe("Emergency")
    expect(categoryLabel("utilities", "beneficiary")).toBe("Utilities")
  })

  it("reconfigures an existing rule instead of creating another", () => {
    expect(ruleLink("wallet", "w1", null)).toBe("/split-rules?create=wallet:w1")
    expect(ruleLink("wallet", "w1", { id: "r9" })).toBe("/split-rules?edit=r9")
  })
})
