import { describe, expect, it } from "vitest"

import { formatDotDate, formatMemberSince, validatePasswordChange, validateProfile, type ProfileDraft } from "./profile-form"

const draft: ProfileDraft = {
  employer: "Talent Nation",
  monthlySalary: "850000",
  payday: "28",
}

describe("profile form", () => {
  it("accepts a complete profile", () => {
    expect(validateProfile(draft)).toEqual({})
  })

  it("flags missing and malformed fields", () => {
    const errors = validateProfile({ ...draft, employer: " ", monthlySalary: "" })
    expect(Object.keys(errors).sort()).toEqual(["employer", "monthlySalary"])
  })

  it("checks password changes", () => {
    expect(validatePasswordChange("old-pass1", "newpass12", "newpass12")).toEqual({})
    expect(validatePasswordChange("", "short", "other")).toEqual({
      current: "Enter your current password",
      next: "Use 8 or more characters with a letter and a number",
      confirm: "Passwords don't match",
    })
    expect(validatePasswordChange("same1234", "same1234", "same1234").next).toBe("Choose a password you haven't used here")
  })

  it("formats dates as in the design", () => {
    expect(formatMemberSince("2024-01-15")).toBe("January 2024")
    expect(formatDotDate("2024-04-24")).toBe("24.04.2024")
  })
})
