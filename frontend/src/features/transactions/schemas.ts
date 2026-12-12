import { z } from "zod"

import { addMonths, isIsoDate, presetRange, todayIn } from "@/lib/dates"

import {
  DISPLAY_STATUSES,
  TRANSACTION_TYPES,
  type DisplayStatus,
  type StatementAccount,
  type TransactionFilters,
  type TransactionType,
} from "./types"

export const SEARCH_MIN_LENGTH = 2

export const uuidish = /^[\w-]{1,64}$/

/** Reads history filters from the URL; anything unknown or malformed is ignored rather than sent. */
export function filtersFromParams(params: URLSearchParams): TransactionFilters {
  const pick = <T extends string>(values: string[], allowed: readonly T[]) =>
    [...new Set(values)].filter((value): value is T => allowed.includes(value as T))
  const idParam = (key: string) => {
    const value = params.get(key)
    return value && uuidish.test(value) ? value : null
  }
  const day = (key: string) => {
    const value = params.get(key)
    return isIsoDate(value) ? value : null
  }
  const walletId = idParam("wallet_id")
  return {
    type: pick<TransactionType>(params.getAll("type"), TRANSACTION_TYPES),
    status: pick<DisplayStatus>(params.getAll("status"), DISPLAY_STATUSES),
    wallet_id: walletId,
    // One destination at a time, as the combined select offers.
    beneficiary_id: walletId ? null : idParam("beneficiary_id"),
    from: day("from"),
    to: day("to"),
    q: params.get("q")?.trim() || null,
  }
}

export function hasActiveFilters(filters: TransactionFilters) {
  return Boolean(
    filters.type.length ||
      filters.status.length ||
      filters.wallet_id ||
      filters.beneficiary_id ||
      filters.from ||
      filters.to ||
      (filters.q && filters.q.length >= SEARCH_MIN_LENGTH),
  )
}

// Statement (FR-23)

export const STATEMENT_PRESETS = [
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "last_3_months", label: "Last 3 months" },
  { value: "custom", label: "Custom" },
] as const
export type StatementPreset = (typeof STATEMENT_PRESETS)[number]["value"]

export const STATEMENT_MAX_MONTHS = 12

export const statementSchema = z
  .object({
    account: z.string().refine((value) => value === "salary" || /^wallet:[\w-]+$/.test(value), "Choose an account"),
    preset: z.enum(["this_month", "last_month", "last_3_months", "custom"]),
    from: z.string(),
    to: z.string(),
    format: z.enum(["csv", "pdf"]),
  })
  .superRefine((values, ctx) => {
    if (values.preset !== "custom") return
    const today = todayIn()
    if (!isIsoDate(values.from)) ctx.addIssue({ code: "custom", path: ["from"], message: "Enter a start date" })
    if (!isIsoDate(values.to)) ctx.addIssue({ code: "custom", path: ["to"], message: "Enter an end date" })
    if (!isIsoDate(values.from) || !isIsoDate(values.to)) return
    if (values.to > today) ctx.addIssue({ code: "custom", path: ["to"], message: "The end date can't be in the future" })
    if (values.from > values.to) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "The start date must be on or before the end date" })
    } else if (addMonths(values.from, STATEMENT_MAX_MONTHS) <= values.to) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "A statement can cover up to 12 months" })
    }
  })

export type StatementValues = z.infer<typeof statementSchema> & { account: StatementAccount }

/** The days a statement form covers: the preset's range, or the custom dates as entered. */
export function statementRange(values: Pick<StatementValues, "preset" | "from" | "to">, today = todayIn()) {
  return values.preset === "custom" ? { from: values.from, to: values.to } : presetRange(values.preset, today)
}
