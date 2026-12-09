import { afterEach, describe, expect, it, vi } from "vitest"

import { api, isActionRestricted } from "@/lib/api-client"
import { createQueryClient } from "@/lib/query-client"
import { getToasts, resetToasts } from "@/lib/toast"
import { jsonResponse, mockFetch } from "@/test/render"

import { onboardingKey } from "./hooks"
import { handleActionRestrictions } from "./restrictions"

afterEach(() => {
  resetToasts()
  vi.unstubAllGlobals()
})

const restricted = {
  error: {
    code: "ACTION_RESTRICTED",
    message: "Verify your identity to activate split rules.",
    fields: null,
    details: { action: "activate_split_rule", reason_code: "KYC_NOT_STARTED", unlock_step: "identity" },
  },
}

describe("403 ACTION_RESTRICTED", () => {
  it("refreshes onboarding and explains the restriction with a link to unlock it", async () => {
    const queryClient = createQueryClient()
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    const stop = handleActionRestrictions(queryClient)
    mockFetch().mockResolvedValueOnce(jsonResponse(403, restricted))

    const error = await api.post("/split-rules/1/activate", {}).catch((caught: unknown) => caught)

    expect(isActionRestricted(error)).toBe(true)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: onboardingKey })
    expect(getToasts()).toEqual([
      expect.objectContaining({
        tone: "error",
        message: "Verify your identity to activate split rules.",
        action: { label: "How to unlock", to: "/kyc/identity" },
      }),
    ])
    stop()
  })
})
