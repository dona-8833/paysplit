import { z } from "zod"

import { koboToInput, parseNairaToKobo } from "@/lib/money"
import { bpToPercentText, parsePercentToBp } from "@/lib/percent"

import type { DestinationType, RuleDetail, RuleInput, RuleMethod } from "./types"

export const ruleSchema = z
  .object({
    name: z.string().trim().min(1, "Give your rule a name").max(60, "Use 60 characters or fewer"),
    destinationType: z.enum(["wallet", "beneficiary"]),
    destinationId: z.string(),
    method: z.enum(["fixed", "percentage"]),
    /** Naira text for fixed rules ("25,000.50"), percent text for percentages ("12.5"). */
    value: z.string(),
    priority: z.string().refine((value) => /^(10|[1-9])$/.test(value), "Choose a priority from 1 to 10"),
  })
  .superRefine((values, ctx) => {
    if (!values.destinationId) {
      ctx.addIssue({
        code: "custom",
        path: ["destinationId"],
        message: values.destinationType === "wallet" ? "Choose a wallet" : "Choose a beneficiary",
      })
    }
    const parsed = values.method === "fixed" ? parseNairaToKobo(values.value) : parsePercentToBp(values.value)
    if (!parsed.ok) ctx.addIssue({ code: "custom", path: ["value"], message: parsed.error })
  })

export type RuleFormValues = z.infer<typeof ruleSchema>

export function emptyRuleValues(preselect?: { type: DestinationType; id: string }): RuleFormValues {
  return {
    name: "",
    destinationType: preselect?.type ?? "wallet",
    destinationId: preselect?.id ?? "",
    method: "fixed",
    value: "",
    priority: "1",
  }
}

export function ruleToValues(rule: RuleDetail): RuleFormValues {
  return {
    name: rule.name,
    destinationType: rule.destination.type,
    destinationId: rule.destination.id,
    method: rule.method,
    value:
      rule.method === "percentage" ? bpToPercentText(rule.percentage_bp ?? 0) : koboToInput(rule.fixed_amount_minor ?? 0),
    priority: String(rule.priority),
  }
}

/** Kobo for fixed rules, basis points for percentages. Only call with validated values. */
export function valueToMinorOrBp(method: RuleMethod, value: string) {
  const parsed = method === "fixed" ? parseNairaToKobo(value) : parsePercentToBp(value)
  if (!parsed.ok) throw new Error(parsed.error)
  return "minor" in parsed ? parsed.minor : parsed.bp
}

export function valuesToInput(values: RuleFormValues): RuleInput {
  return {
    name: values.name.trim(),
    destination_type: values.destinationType,
    destination_id: values.destinationId,
    method: values.method,
    value: valueToMinorOrBp(values.method, values.value),
    priority: Number(values.priority),
  }
}

/** Server field names -> form fields, for 422 errors. */
export const FIELD_MAP: Record<string, keyof RuleFormValues> = {
  name: "name",
  destination_type: "destinationType",
  destination_id: "destinationId",
  method: "method",
  value: "value",
  fixed_amount_minor: "value",
  percentage_bp: "value",
  priority: "priority",
}
