import { useSyncExternalStore } from "react"
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import {
  clearAccessToken,
  getAccessToken,
  isSessionChecked,
  onSessionLost,
  onSessionRefreshed,
  setAccessToken,
  subscribeAccessToken,
} from "@/lib/api-client"
import { forgetVerification } from "@/features/onboarding/verification-store"
import { resetProfile, updateProfile } from "@/lib/profile"
import { clearCustomerCache } from "@/lib/query-client"
import { resetToasts } from "@/lib/toast"

import { getMe, login, logout, register, resendVerification, verifyEmail } from "./api"
import type { UserOut, VerifyEmailResponse } from "./schemas"

export const authMeKey = ["auth", "me"] as const

/** The in-memory access token, re-rendering when it is set or cleared. */
export function useAccessToken() {
  return useSyncExternalStore(subscribeAccessToken, getAccessToken, () => null)
}

/** False until the app has asked the server whether the refresh cookie still holds a session. */
export function useSessionChecked() {
  return useSyncExternalStore(subscribeAccessToken, isSessionChecked, () => false)
}

/** Stores a new session: the token in memory, the user in the query cache and the profile store. */
export function applySession(queryClient: QueryClient, { access_token, user }: VerifyEmailResponse) {
  setAccessToken(access_token)
  queryClient.setQueryData<UserOut>(authMeKey, user)
  // The header and settings still read the local profile store; keep the name and email real.
  updateProfile({ firstName: user.first_name, lastName: user.last_name, email: user.email })
}

/** Keeps the cached user in step with silent refreshes (they return the user too). */
export function syncRefreshedSessions(queryClient: QueryClient) {
  return onSessionRefreshed((session) => {
    const { user } = session as VerifyEmailResponse
    if (user) applySession(queryClient, session as VerifyEmailResponse)
  })
}

export function useRegister() {
  return useMutation({ mutationFn: register })
}

export function useVerifyEmail() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: verifyEmail, onSuccess: (session) => applySession(queryClient, session) })
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: login, onSuccess: (session) => applySession(queryClient, session) })
}

/**
 * Ends the session on the server, then forgets everything locally. Local sign-out happens even if
 * the request fails (offline): the cookie then expires on its own or is rotated away next sign-in.
 */
export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => logout().catch(() => undefined),
    onSettled: () => clearLocalSession(queryClient),
  })
}

/**
 * Forgets everything held for the signed-in user: the access token, every cached customer response,
 * the profile store, toasts and the KYC attempt id. Used on sign-out and when the session is lost.
 * The admin console's cache (keys under "admin") belongs to a separate session and stays.
 */
export function clearLocalSession(queryClient: QueryClient) {
  clearAccessToken()
  clearCustomerCache(queryClient)
  resetProfile()
  resetToasts()
  forgetVerification()
}

/** A signed-in request got a 401 and the refresh failed: clear the session's data. */
export function clearOnSessionLost(queryClient: QueryClient) {
  return onSessionLost(() => clearLocalSession(queryClient))
}

export function useResendVerification() {
  return useMutation({ mutationFn: resendVerification })
}

export function useMe() {
  const token = useAccessToken()
  return useQuery({ queryKey: authMeKey, queryFn: getMe, enabled: Boolean(token) })
}

/** The signed-in user's first name, or null until it has loaded (never placeholder data). */
export function useFirstName() {
  return useMe().data?.first_name ?? null
}
