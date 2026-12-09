import { describe, expect, it } from "vitest"

import { INITIAL_RULES, monthlyAmount, summarise } from "./data"

describe("split rules", () => {
  it("works out each rule's monthly amount", () => {
    expect(monthlyAmount({ method: "fixed", value: 50_000 })).toBe(50_000)
    expect(monthlyAmount({ method: "percentage", value: 15 }, 250_000)).toBe(37_500)
  })

  it("summarises active rules as in the design", () => {
    const summary = summarise(INITIAL_RULES)
    expect(summary.allocated).toBe(612_500)
    expect(summary.remainder).toBe(237_500)
    expect(summary.percent).toBe(72)
    expect(summary.segments.map((segment) => segment.rule.priority)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it("never allocates more than the salary", () => {
    const summary = summarise(
      [
        { ...INITIAL_RULES[0], method: "percentage", value: 80 },
        { ...INITIAL_RULES[1], method: "percentage", value: 50 },
      ],
      100_000,
    )
    expect(summary.segments.map((segment) => segment.amount)).toEqual([80_000, 20_000])
    expect(summary.remainder).toBe(0)
  })
})
