import type { ReactNode } from "react"

import { RestrictionNotice } from "@/components/common/RestrictionNotice"
import { Button } from "@/components/ui/button"
import { errorMessage, errorReference } from "@/lib/errors"
import { isUnconfirmed, UNCONFIRMED_MESSAGE } from "@/lib/idempotency"
import { describeRestriction } from "@/lib/restrictions"

type FormErrorProps = {
  error: unknown
  children?: ReactNode
  /**
   * For money confirmations: when the outcome is unknown (network error or 5xx), say so and offer
   * Retry, which must resend with the same Idempotency-Key.
   */
  onRetryUnconfirmed?: () => void
  retryPending?: boolean
}

/** A form-level error: restrictions through the presenter, anything else in the shared wording. */
export function FormError({ error, children, onRetryUnconfirmed, retryPending }: FormErrorProps) {
  if (!error) return null
  const restriction = describeRestriction(error)
  if (restriction) return <RestrictionNotice restriction={restriction} role="alert" />
  const reference = errorReference(error)
  if (onRetryUnconfirmed && isUnconfirmed(error)) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 rounded-[12px] bg-[#fff6e5] px-4 py-3 text-sm leading-5 text-[#5c3d0c]">
        <p>{UNCONFIRMED_MESSAGE}</p>
        {reference && <p className="text-xs text-[#8a5a12]">{reference}</p>}
        <Button type="button" variant="light-outline" disabled={retryPending} onClick={onRetryUnconfirmed}>
          {retryPending ? "Retrying…" : "Retry"}
        </Button>
      </div>
    )
  }
  return (
    <div role="alert" className="flex flex-col gap-1 text-sm leading-5 text-destructive">
      <p>{errorMessage(error)}</p>
      {reference && <p className="text-xs text-ink-600">{reference}</p>}
      {children}
    </div>
  )
}
