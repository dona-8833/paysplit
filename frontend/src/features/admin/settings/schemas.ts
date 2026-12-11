import { isValidPhoneNumber } from "libphonenumber-js"
import { z } from "zod"

/** Admin profile (FR-33). The phone is Nigerian by default and optional. */
export const profileSchema = z.object({
  first_name: z.string().trim().min(1, "Enter your first name").max(60, "Use 60 characters or fewer"),
  last_name: z.string().trim().min(1, "Enter your last name").max(60, "Use 60 characters or fewer"),
  phone: z
    .string()
    .trim()
    .refine((value) => !value || isValidPhoneNumber(value, "NG"), "Enter a valid Nigerian mobile number"),
})
export type ProfileValues = z.infer<typeof profileSchema>
