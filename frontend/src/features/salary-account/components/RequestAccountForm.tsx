import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"

import { RestrictionNotice } from "@/components/common/RestrictionNotice"
import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { isApiError } from "@/lib/api-client"
import { describeRestriction } from "@/lib/restrictions"

import { useRequestSalaryAccount } from "../hooks"
import { emptyValues, requiredFieldsSchema } from "../schemas"
import type { RequiredField } from "../types"

const INPUT_TYPES: Record<string, string> = { email: "email", tel: "tel", phone: "tel", date: "date", number: "text" }

function errorMessage(error: unknown) {
  if (!isApiError(error)) return "We couldn't request your account. Please try again."
  if (error.code === "SALARY_ACCOUNT_EXISTS") return "You already have a salary account. Refresh to see it."
  return error.message || "We couldn't request your account. Please try again."
}

/**
 * The provider's extra details, generated from required_fields. Sensitive values never autocomplete,
 * are cleared after submitting, and aren't kept in the query cache.
 */
export function RequestAccountForm({ fields }: { fields: RequiredField[] }) {
  const request = useRequestSalaryAccount()
  const form = useForm<Record<string, string>>({
    resolver: zodResolver(requiredFieldsSchema(fields)),
    defaultValues: emptyValues(fields),
  })

  async function onSubmit(values: Record<string, string>) {
    try {
      await request.mutateAsync(values)
    } catch (error) {
      const fieldErrors = isApiError(error) ? error.fields : null
      for (const [key, message] of Object.entries(fieldErrors ?? {})) {
        if (fields.some((field) => field.key === key)) form.setError(key, { message })
      }
    } finally {
      // Never leave sensitive values in the form (or the mutation's variables) once sent.
      for (const field of fields) if (field.sensitive) form.setValue(field.key, "")
    }
  }

  const restriction = request.isError ? describeRestriction(request.error) : null
  const hasFieldErrors = isApiError(request.error) && Boolean(request.error.fields)

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5 font-inter">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg leading-6 font-medium text-ink-900">Request your salary account</h2>
        <p className="text-sm leading-5 text-ink-600">Our banking partner needs a few more details to open it.</p>
      </div>
      {fields.map((field) => (
        <TextField
          key={field.key}
          label={field.required ? `${field.label} *` : field.label}
          type={INPUT_TYPES[field.type] ?? "text"}
          inputMode={field.type === "number" ? "numeric" : undefined}
          autoComplete={field.sensitive ? "off" : undefined}
          spellCheck={field.sensitive ? false : undefined}
          error={form.formState.errors[field.key]?.message}
          {...form.register(field.key)}
        />
      ))}
      {request.isError &&
        !hasFieldErrors &&
        (restriction ? (
          <RestrictionNotice restriction={restriction} role="alert" />
        ) : (
          <p role="alert" className="text-sm leading-5 text-destructive">
            {errorMessage(request.error)}
          </p>
        ))}
      <Button type="submit" variant="brand" size="xl" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Requesting…" : "Request account"}
      </Button>
    </form>
  )
}
