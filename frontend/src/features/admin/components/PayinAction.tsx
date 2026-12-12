import { Link } from "react-router"

import { Button } from "@/components/ui/button"

import type { PayinEligibility } from "../users/schemas"
import { newPayinPath } from "../lib/paths"
import { IfPermitted } from "./IfPermitted"



/**
 * "Pay salary" (an admin test pay-in) for an eligible user (if the role may start one); otherwise a disabled control with
 * the reason as visible text, never in a tooltip only.
 */
export function PayinAction({ userId, name, payin }: { userId: string; name: string; payin: PayinEligibility }) {
  if (!payin.eligible) {
    return (
      <span className="flex flex-col items-start gap-1">
        <Button type="button" variant="light-outline" disabled className="h-8 rounded-[8px] px-3 text-xs">
          Pay salary
        </Button>
        <span className="text-xs leading-4 text-[#555653]">Not eligible: {payin.reason ?? "this user can't receive a pay-in."}</span>
      </span>
    )
  }
  return (
    <IfPermitted permission="payins_create" lockedLabel="Pay salary">
      <Button asChild variant="brand" className="h-8 rounded-[8px] px-3 text-xs">
        <Link to={newPayinPath(userId)} aria-label={`Pay salary to ${name}`}>
          Pay salary
        </Link>
      </Button>
    </IfPermitted>
  )
}
