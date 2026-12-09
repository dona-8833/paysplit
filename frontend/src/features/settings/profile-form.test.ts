import { describe, expect, it } from "vitest"

import { formatDotDate, formatPhone, formatMemberSince, validatePasswordChange, validateProfile, type ProfileDraft } from "./profile-form"

const draft: ProfileDraft = {
  firstName: "Paul",
  lastName: "Clarke",
  email: "paul@example.com",
  countryCode: "+234",
  phone: "8035674567",
  employer: "Talent Nation",
  monthlySalary: "850000",
  payday: "28",
}

describe("profile form", () => {
  it("accepts a complete profile", () => {
    expect(validateProfile(draft)).toEqual({})
  })

  it("flags missing and malformed fields", () => {
    const errors = validateProfile({ ...draft, firstName: " ", email: "paul@", phone: "12", monthlySalary: "" })
    expect(Object.keys(errors).sort()).toEqual(["email", "firstName", "monthlySalary", "phone"])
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

  it("groups phone numbers for display", () => {
    expect(formatPhone("8035674567")).toBe("803 567 4567")
    expect(formatPhone("80356")).toBe("803 56")
    expect(formatPhone("80")).toBe("80")
  })

  it("formats dates as in the design", () => {
    expect(formatMemberSince("2024-01-15")).toBe("January 2024")
    expect(formatDotDate("2024-04-24")).toBe("24.04.2024")
  })
})
