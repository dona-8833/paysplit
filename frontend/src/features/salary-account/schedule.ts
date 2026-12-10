import { ordinal } from "@/lib/format"

/** Days 1–31 for the expected salary day select. */
export const SALARY_DAYS = Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: ordinal(index + 1) }))

export const SHORT_MONTH_HELP = "If a month is shorter, we'll use its last day."
