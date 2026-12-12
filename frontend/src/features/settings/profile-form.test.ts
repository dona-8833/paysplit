import { describe, expect, it } from "vitest"

import { accountId, formatMemberSince } from "./profile-form"

describe("profile card dates", () => {
  it("formats the join date as in the design", () => {
    expect(formatMemberSince("2024-01-15")).toBe("January 2024")
    expect(formatMemberSince("2026-12-01T09:00:00Z")).toBe("December 2026")
  })
})

describe("accountId", () => {
  it("is USER and the first 8 hex digits of the id, upper case", () => {
    expect(accountId("0842196a-3b1c-4d2e-8f00-123456789abc")).toBe("USER0842196A")
  })
})
