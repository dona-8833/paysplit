import type { ReactNode } from "react"

import { RestrictionNotice } from "@/components/common/RestrictionNotice"
import { isApiError } from "@/lib/api-client"
import { describeRestriction } from "@/lib/restrictions"

/** A form-level error: restrictions through the presenter, anything else as the server's message. */
export function FormError({ error, children }: { error: unknown; children?: ReactNode }) {
  if (!error) return null
  const restriction = describeRestriction(error)
  if (restriction) return <RestrictionNotice restriction={restriction} role="alert" />
  return (
    <div role="alert" className="flex flex-col gap-1 text-sm leading-5 text-destructive">
      <p>{isApiError(error) ? error.message : "Something went wrong. Please try again."}</p>
      {children}
    </div>
  )
}
