import { z } from "zod"

import type { RequiredField } from "./types"

function safePattern(pattern: string | null | undefined) {
  if (!pattern) return null
  try {
    return new RegExp(`^(?:${pattern})$`)
  } catch {
    return null
  }
}

/** A zod schema for the provider's extra fields, from the server's required_fields. */
export function requiredFieldsSchema(fields: RequiredField[]) {
  const shape: Record<string, z.ZodType<string>> = {}
  for (const field of fields) {
    const pattern = safePattern(field.pattern)
    shape[field.key] = z
      .string()
      .trim()
      .superRefine((value, ctx) => {
        if (!value) {
          if (field.required) ctx.addIssue({ code: "custom", message: `Enter your ${field.label.toLowerCase()}` })
          return
        }
        if (pattern && !pattern.test(value)) ctx.addIssue({ code: "custom", message: `Check your ${field.label.toLowerCase()}` })
      })
  }
  // The keys come from the server, so the object type is a plain string record.
  return z.object(shape) as unknown as z.ZodType<Record<string, string>, Record<string, string>>
}

export function emptyValues(fields: RequiredField[]) {
  return Object.fromEntries(fields.map((field) => [field.key, ""]))
}
