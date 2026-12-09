import { api } from "@/lib/api-client"

import type { Onboarding } from "./types"

/** GET /me/onboarding: step statuses, next step and what the user may do. */
export function getOnboarding() {
  return api.get<Onboarding>("/me/onboarding")
}
