import { useSyncExternalStore } from "react"

import { createApiClient, type RequestOptions } from "@/lib/api-client"

/**
 * The admin console's API client (FR-29). Built from the same factory as the customer client, with
 * its OWN in-memory access token, its own refresh (POST /admin/auth/refresh, which reads the
 * ps_admin_refresh cookie) and its own 401 handling. It never sees the customer token, and the
 * customer client never sees this one.
 */
export const adminClient = createApiClient({
  refreshPath: "/admin/auth/refresh",
  // Sign-in, MFA, reset and step-up answer 401 for a wrong secret: never refresh-and-retry them.
  noRetry: ["/admin/auth/"],
  noRefreshCodes: ["INVALID_CREDENTIALS", "INVALID_CODE", "INVALID_PASSWORD", "MFA_TOKEN_EXPIRED"],
})

export const adminApi = adminClient.api

/** The header protected admin requests carry the step-up token in. */
export const ADMIN_STEP_UP_HEADER = "X-Admin-Step-Up-Token"

/** Request options carrying a step-up token, when there is one. */
export function withAdminStepUp(token: string | undefined, init: RequestOptions = {}): RequestOptions {
  if (!token) return init
  return { ...init, headers: { ...(init.headers as Record<string, string> | undefined), [ADMIN_STEP_UP_HEADER]: token } }
}

/** The admin access token, re-rendering when it is set or cleared. */
export function useAdminToken() {
  return useSyncExternalStore(adminClient.subscribeAccessToken, adminClient.getAccessToken, () => null)
}

/** False until the console has asked the server whether the admin refresh cookie holds a session. */
export function useAdminSessionChecked() {
  return useSyncExternalStore(adminClient.subscribeAccessToken, adminClient.isSessionChecked, () => false)
}
