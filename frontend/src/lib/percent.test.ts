import { describe, expect, it } from "vitest"

import { bpToPercentText, formatBp, parsePercentToBp, shareOfMinor } from "./percent"

describe("percentages as basis points", () => {
  it("parses typed percentages without floating point", () => {
    expect(parsePercentToBp("12.5")).toEqual({ ok: true, bp: 1250 })
    expect(parsePercentToBp("0.01")).toEqual({ ok: true, bp: 1 })
    expect(parsePercentToBp("100")).toEqual({ ok: true, bp: 10_000 })
    expect(parsePercentToBp("33.33%")).toEqual({ ok: true, bp: 3333 })
    expect(parsePercentToBp(".5")).toEqual({ ok: true, bp: 50 })
    expect(parsePercentToBp("0.29")).toEqual({ ok: true, bp: 29 })
  })

  it("rejects values outside 0.01 to 100 and extra decimals", () => {
    expect(parsePercentToBp("").ok).toBe(false)
    expect(parsePercentToBp("0").ok).toBe(false)
    expect(parsePercentToBp("100.01").ok).toBe(false)
    expect(parsePercentToBp("12.345").ok).toBe(false)
    expect(parsePercentToBp("-5").ok).toBe(false)
    expect(parsePercentToBp("1e2").ok).toBe(false)
  })

  it("formats basis points back to text", () => {
    expect(bpToPercentText(1250)).toBe("12.5")
    expect(bpToPercentText(1000)).toBe("10")
    expect(bpToPercentText(1)).toBe("0.01")
    expect(formatBp(10_000)).toBe("100%")
  })

  it("takes a share of an amount, rounding down", () => {
    expect(shareOfMinor(85_000_000, 1250)).toBe(10_625_000)
    expect(shareOfMinor(333, 5000)).toBe(166)
    expect(shareOfMinor(9_000_000_000_000_000, 10_000)).toBe(9_000_000_000_000_000)
  })
})
