import type { QueryClient } from "@tanstack/react-query"

import { settingsPath } from "@/features/settings/sections"
import { onActionRestricted } from "@/lib/api-client"
import { ACCOUNT_CLOSING } from "@/lib/restrictions"
import { toast } from "@/lib/toast"

import { reasonMessage } from "./copy"
import { onboardingKey } from "./hooks"
import { stepPath } from "./step-routes"
import { STEP_KEYS, type ActionRestrictedDetails, type StepKey } from "./types"

function unlockStep(details: Record<string, unknown> | null): StepKey | null {
  const step = details?.unlock_step
  return typeof step === "string" && (STEP_KEYS as readonly string[]).includes(step) ? (step as StepKey) : null
}

/**
 * When any request is refused with 403 ACTION_RESTRICTED: our onboarding view was stale,
 * so refetch it, and tell the user why (server message), with a link to the unlocking step.
 * Returns the unsubscribe function.
 */
export function handleActionRestrictions(queryClient: QueryClient) {
  return onActionRestricted((error) => {
    void queryClient.invalidateQueries({ queryKey: onboardingKey })
    const details = error.details as Partial<ActionRestrictedDetails> | null
    const step = unlockStep(error.details)
    toast({
      tone: "error",
      message: reasonMessage(details?.reason_code, error.message),
      action: step
        ? { label: "How to unlock", to: stepPath(step) }
        : details?.reason_code === ACCOUNT_CLOSING
          ? { label: "View closure request", to: settingsPath("close-account") }
          : undefined,
    })
  })
}
