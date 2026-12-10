import { describe, expect, it } from "vitest"

import { koboToInput, parseNairaToKobo } from "./money"

describe("naira to kobo", () => {
  it("converts without floating-point error", () => {
    expect(parseNairaToKobo("1,500.5")).toEqual({ ok: true, minor: 150_050 })
    expect(parseNairaToKobo("0.29")).toEqual({ ok: true, minor: 29 })
    expect(parseNairaToKobo("1.13")).toEqual({ ok: true, minor: 113 })
    expect(parseNairaToKobo("₦25,000")).toEqual({ ok: true, minor: 2_500_000 })
    expect(parseNairaToKobo(".5")).toEqual({ ok: true, minor: 50 })
  })

  it("rejects zero, negatives, extra decimals and text", () => {
    for (const bad of ["", "0", "0.00", "-5", "1.234", "12a", "1.2.3"]) {
      expect(parseNairaToKobo(bad).ok, bad).toBe(false)
    }
  })

  it("formats kobo back for inputs", () => {
    expect(koboToInput(150_050)).toBe("1,500.50")
    expect(koboToInput(2_500_000)).toBe("25,000")
    expect(koboToInput(5)).toBe("0.05")
  })
})
