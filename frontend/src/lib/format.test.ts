import { describe, expect, it } from "vitest"

import {
  formatAmountInput,
  formatDate,
  formatMinorNaira,
  formatNaira,
  greeting,
  longDateParts,
  ordinal,
  parseAmountInput,
  previousMonthName,
  timeZoneForCountry,
} from "./format"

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

describe("money and server dates", () => {
  it("formats kobo as naira", () => {
    expect(formatMinorNaira(1_250_050)).toBe("₦12,500.50")
    expect(formatMinorNaira(0)).toBe("₦0.00")
  })

  it("uses Lagos time for Nigerian profiles", () => {
    expect(timeZoneForCountry("NG")).toBe("Africa/Lagos")
    expect(timeZoneForCountry("ng")).toBe("Africa/Lagos")
    expect(timeZoneForCountry(null)).toBeUndefined()
  })

  it("shows a date-only value as that calendar day, and timestamps in the given zone", () => {
    expect(formatDate("2026-12-28", { locale: "en-GB" })).toBe("28 December 2026")
    expect(formatDate("2026-12-28", { locale: "en-GB", short: true })).toBe("28 Dec")
    // 23:30 UTC on the 31st is already 1 January in Lagos.
    expect(formatDate("2026-12-31T23:30:00Z", { locale: "en-GB", timeZone: "Africa/Lagos" })).toBe("1 January 2027")
  })

  it("names the month before a date", () => {
    expect(previousMonthName("2027-01-28", "en-GB")).toBe("December")
    expect(previousMonthName("2026-03-31", "en-GB")).toBe("February")
  })
})
