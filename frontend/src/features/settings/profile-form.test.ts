import { describe, expect, it } from "vitest"

import { formatMemberSince } from "./profile-form"

describe("profile card dates", () => {
  it("formats the join date as in the design", () => {
    expect(formatMemberSince("2024-01-15")).toBe("January 2024")
    expect(formatMemberSince("2026-12-01T09:00:00Z")).toBe("December 2026")
  })
})
