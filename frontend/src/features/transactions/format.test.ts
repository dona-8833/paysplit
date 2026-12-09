import { describe, expect, it } from "vitest"

import { TRANSACTIONS, TOTAL_TRANSACTIONS } from "./data"
import { formatDetailDate, formatSignedAmount, formatTableDate } from "./format"

describe("transaction formatting", () => {
  it("formats dates in Lagos time", () => {
    expect(formatTableDate("2025-11-21T11:00:00.000Z")).toBe("Nov 21, 2025 | 12:00PM")
    expect(formatDetailDate("2026-10-25T08:00:00.000Z")).toBe("Oct 25, 2026 at 09:00 AM")
  })

  it("signs amounts by direction", () => {
    expect(formatSignedAmount({ kind: "wallet", amount: 850_000 })).toBe("-₦850,000")
    expect(formatSignedAmount({ kind: "beneficiary", amount: 150_000 })).toBe("-₦150,000")
    expect(formatSignedAmount({ kind: "salary", amount: 850_000 })).toBe("₦850,000")
  })

  it("builds a ledger with unique references", () => {
    expect(TRANSACTIONS).toHaveLength(TOTAL_TRANSACTIONS)
    expect(new Set(TRANSACTIONS.map((tx) => tx.reference)).size).toBe(TOTAL_TRANSACTIONS)
    expect(TRANSACTIONS[0].reference).toBe("PAY-20251121-9901")
  })
})
