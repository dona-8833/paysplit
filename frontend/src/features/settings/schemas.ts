import { isValidPhoneNumber, type CountryCode } from "libphonenumber-js"
import { z } from "zod"

import { NAME_MAX_LENGTH, PASSWORD_RULES } from "@/features/auth/schemas"

import { CLOSURE_REASONS } from "./types"

const nameField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter your ${label}`)
    .max(NAME_MAX_LENGTH, `Use ${NAME_MAX_LENGTH} characters or fewer`)

/** Names and phone (FR-25). The phone is checked against the profile's country, like FR-03. */
export function personalDetailsSchema(countryCode: string | null | undefined) {
  return z
    .object({
      first_name: nameField("first name"),
      last_name: nameField("last name"),
      phone: z.string().trim().min(1, "Enter your mobile phone number"),
    })
    .superRefine((value, ctx) => {
      if (countryCode && value.phone && !isValidPhoneNumber(value.phone, countryCode as CountryCode)) {
        ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter a valid mobile number for your country" })
      }
    })
}

export type PersonalDetailsValues = z.infer<ReturnType<typeof personalDetailsSchema>>

const OWN_RULES = PASSWORD_RULES.filter((rule) => rule.id !== "not-email")
const NOT_EMAIL = PASSWORD_RULES.find((rule) => rule.id === "not-email")!

/** Change password: the FR-01 rules for the new one, which must differ from the current one. */
export function passwordChangeSchema(email: string) {
  return z
    .object({
      current_password: z.string().min(1, "Enter your current password"),
      new_password: z.string().trim().min(1, "Enter a new password"),
      confirm_password: z.string().trim().min(1, "Confirm your new password"),
    })
    .superRefine((values, ctx) => {
      const next = values.new_password
      const failed = OWN_RULES.find((rule) => !rule.test(next, "")) ?? (NOT_EMAIL.test(next, email) ? null : NOT_EMAIL)
      if (next && failed) ctx.addIssue({ code: "custom", path: ["new_password"], message: failed.message })
      else if (next && next === values.current_password.trim()) {
        ctx.addIssue({ code: "custom", path: ["new_password"], message: "Choose a password that's different from your current one" })
      }
      if (values.confirm_password && values.confirm_password !== next) {
        ctx.addIssue({ code: "custom", path: ["confirm_password"], message: "Passwords do not match" })
      }
    })
}

export type PasswordChangeValues = z.infer<ReturnType<typeof passwordChangeSchema>>

export function newEmailSchema(currentEmail: string) {
  return z.object({
    new_email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "Enter your new email address")
      .pipe(z.email("Enter a valid email address"))
      .refine((email) => email !== currentEmail.trim().toLowerCase(), "That's already your email address"),
  })
}

export const CLOSURE_REASON_TEXT_MAX = 500
export const CLOSURE_CONFIRM_TEXT = "CLOSE"

const reasonValues = CLOSURE_REASONS.map((reason) => reason.value) as [string, ...string[]]

export const closureSchema = z
  .object({
    reason_code: z.enum(reasonValues, { error: "Choose a reason" }),
    reason_text: z.string().trim().max(CLOSURE_REASON_TEXT_MAX, `Use ${CLOSURE_REASON_TEXT_MAX} characters or fewer`),
    confirm_text: z.string(),
  })
  .superRefine((values, ctx) => {
    if (values.reason_code === "other" && !values.reason_text) {
      ctx.addIssue({ code: "custom", path: ["reason_text"], message: "Tell us a little about why" })
    }
    if (values.confirm_text !== CLOSURE_CONFIRM_TEXT) {
      ctx.addIssue({ code: "custom", path: ["confirm_text"], message: `Type ${CLOSURE_CONFIRM_TEXT} to confirm` })
    }
  })

export type ClosureValues = z.infer<typeof closureSchema>
