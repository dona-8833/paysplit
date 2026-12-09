import { describe, expect, it } from "vitest"

import { formatAmountInput, formatNaira, greeting, longDateParts, ordinal, parseAmountInput } from "./format"

describe("format", () => {
  it("formats naira amounts with grouping", () => {
    expect(formatNaira(850000)).toBe("₦850,000")
    expect(formatAmountInput("1500000")).toBe("₦1,500,000")
    expect(formatAmountInput("")).toBe("")
  })

  it("parses typed amounts back to digits", () => {
    expect(parseAmountInput("₦1,500,000")).toBe("1500000")
    expect(parseAmountInput("007")).toBe("7")
  })

  it("builds day ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 28].map(ordinal)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "28th",
    ])
  })
})

describe("dashboard dates", () => {
  it("greets by time of day", () => {
    expect(greeting(new Date(2025, 11, 25, 9))).toBe("Good Morning")
    expect(greeting(new Date(2025, 11, 25, 14))).toBe("Good Afternoon")
    expect(greeting(new Date(2025, 11, 25, 19))).toBe("Good Evening")
  })

  it("splits the long date into weekday and the rest", () => {
    expect(longDateParts(new Date(2025, 11, 25))).toEqual({ weekday: "Thursday", rest: "December 25th, 2025" })
  })
})
