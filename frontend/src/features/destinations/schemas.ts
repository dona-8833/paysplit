import { z } from "zod"

import { parseNairaToKobo } from "@/lib/money"

import { BENEFICIARY_CATEGORIES, WALLET_CATEGORIES } from "./types"

const walletCategories = WALLET_CATEGORIES.map((entry) => entry.value) as [string, ...string[]]
const beneficiaryCategories = BENEFICIARY_CATEGORIES.map((entry) => entry.value) as [string, ...string[]]

/** Optional naira amount typed as text; empty means "none". */
const optionalAmount = z.string().superRefine((value, ctx) => {
  if (!value.trim()) return
  const parsed = parseNairaToKobo(value)
  if (!parsed.ok) ctx.addIssue({ code: "custom", message: parsed.error })
})

export const walletSchema = z
  .object({
    name: z.string().trim().min(1, "Give your wallet a name").max(40, "Use 40 characters or fewer"),
    category: z.string().refine((value) => walletCategories.includes(value), "Choose a category"),
    target: optionalAmount,
    /** "No Targeted Amount": the wallet has no goal. */
    noTarget: z.boolean(),
    /** Optional; matches the API's 200-character limit. */
    description: z.string().trim().max(200, "Use 200 characters or fewer"),
    accent: z.enum(["green", "orange", "purple", "blue"]),
  })
  .superRefine((values, ctx) => {
    if (!values.noTarget && !values.target.trim()) {
      ctx.addIssue({ code: "custom", path: ["target"], message: "Enter a target amount, or tick No Targeted Amount" })
    }
  })
export type WalletFormValues = z.infer<typeof walletSchema>

/** Letters, numbers, spaces and . , ' - / & ( ): what banks accept in a narration. */
export const NARRATION_PATTERN = /^[A-Za-z0-9 .,'\-/&()]*$/

export const beneficiarySchema = z.object({
  name: z.string().trim().min(1, "Enter the beneficiary's name").max(60, "Use 60 characters or fewer"),
  category: z.string().refine((value) => beneficiaryCategories.includes(value), "Choose a category"),
  bankCode: z.string().min(1, "Choose the bank from the list"),
  /** Optional when editing (blank keeps the saved number). */
  accountNumber: z.string().refine((value) => value === "" || /^\d{10}$/.test(value), "Account numbers have 10 digits"),
  narration: z
    .string()
    .trim()
    .max(50, "Use 50 characters or fewer")
    .regex(NARRATION_PATTERN, "Use letters, numbers, spaces and . , ' - / & ( ) only"),
})
export type BeneficiaryFormValues = z.infer<typeof beneficiarySchema>
