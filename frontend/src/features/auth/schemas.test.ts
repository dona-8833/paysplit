import { describe, expect, it } from "vitest"

import { checkPasswordRules, registerSchema, verifyEmailSchema } from "./schemas"

const valid = {
  first_name: "  Ada ",
  last_name: "Lovelace",
  email: "ada@example.com",
  password: "analytical1",
  confirm_password: "analytical1",
}

function fieldErrors(input: Record<string, string>) {
  const result = registerSchema.safeParse(input)
  if (result.success) return {}
  return Object.fromEntries(result.error.issues.map((issue) => [issue.path.join("."), issue.message]))
}

describe("registerSchema", () => {
  it("accepts valid details and trims names", () => {
    const result = registerSchema.parse(valid)
    expect(result.first_name).toBe("Ada")
  })

  it.each([
    ["short", "abc12", "Password must be at least 8 characters"],
    ["no number", "abcdefghijk", "Password must contain at least one number"],
    ["no letter", "12345678901", "Password must contain at least one letter"],
  ])("rejects a password with %s", (_, password, message) => {
    expect(fieldErrors({ ...valid, password, confirm_password: password }).password).toBe(message)
  })

  it("rejects a password equal to the email, ignoring case", () => {
    const input = { ...valid, email: "ada1@example.com", password: "ADA1@example.com", confirm_password: "ADA1@example.com" }
    expect(fieldErrors(input).password).toBe("Password must not be the same as your email")
  })

  it("puts the mismatch on confirm_password, even while other fields are empty", () => {
    const errors = fieldErrors({ ...valid, first_name: "", confirm_password: "different1x" })
    expect(errors.confirm_password).toBe("Passwords do not match")
    expect(errors.first_name).toBe("Enter your first name")
  })

  it("limits names to 50 characters", () => {
    expect(fieldErrors({ ...valid, last_name: "x".repeat(51) }).last_name).toMatch(/50 characters/)
  })
})

describe("checkPasswordRules", () => {
  it("reports each rule's live state", () => {
    const state = Object.fromEntries(checkPasswordRules("abc", "a@b.co").map((rule) => [rule.id, rule.met]))
    expect(state).toEqual({ length: false, letter: true, number: false, "not-email": true })
  })
})

describe("verifyEmailSchema", () => {
  it("requires exactly six digits", () => {
    expect(verifyEmailSchema.safeParse({ email: "a@b.co", code: "123456" }).success).toBe(true)
    for (const code of ["12345", "1234567", "12345a"]) {
      expect(verifyEmailSchema.safeParse({ email: "a@b.co", code }).success).toBe(false)
    }
  })
})
