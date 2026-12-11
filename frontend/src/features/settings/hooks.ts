import { useCallback, useEffect, useRef, useState } from "react"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import { authMeKey, useAccessToken } from "@/features/auth/hooks"
import type { UserOut } from "@/features/auth/schemas"
import { useStepUp } from "@/features/auth/step-up/step-up"
import { invalidateOnboarding, profileKey } from "@/features/onboarding/hooks"
import { refreshAccessToken, setAccessToken } from "@/lib/api-client"
import { updateProfile as updateLocalProfile } from "@/lib/profile"

import {
  cancelClosure,
  cancelEmailChange,
  changePassword,
  confirmEmailChange,
  confirmUnsubscribe,
  getClosure,
  getNotificationLog,
  getSecurityActivity,
  getNotificationPreferences,
  patchProfile,
  previewUnsubscribe,
  requestClosure,
  startEmailChange,
  updateNotificationPreferences,
} from "./api"
import type {
  ChannelKey,
  Closure,
  ClosureBody,
  NotificationPreferences,
  PasswordChange,
  ProfileOut,
  ProfilePatch,
} from "./types"

export { profileKey }
export const notificationPreferencesKey = ["me", "notification-preferences"] as const
export const notificationsKey = ["me", "notifications"] as const
export const closureKey = ["me", "closure"] as const
/** Refreshed after any password, email, phone or step-up action (FR-26). */
export const securityActivityKey = ["me", "security-activity"] as const

/** A security-relevant change happened (or was attempted): the activity list is out of date. */
export function invalidateSecurityActivity(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: securityActivityKey })
}
const unsubscribeKey = ["notifications", "unsubscribe"] as const

// --- Profile, email and password (FR-25) ---

/** PATCH /me/profile through step-up (a phone change asks for the password). */
export function useUpdateProfileDetails() {
  const queryClient = useQueryClient()
  const stepUp = useStepUp()
  return useMutation({
    mutationFn: (body: ProfilePatch) => stepUp.run((token) => patchProfile(body, token)),
    // The variables hold the phone number: drop them as soon as nothing observes the mutation.
    gcTime: 0,
    onSuccess: async (profile: ProfileOut) => {
      queryClient.setQueryData(profileKey, profile)
      updateLocalProfile({ firstName: profile.first_name, lastName: profile.last_name })
      await invalidateOnboarding(queryClient)
    },
    onSettled: () => invalidateSecurityActivity(queryClient),
  })
}

/**
 * PUT /auth/password. Not a React Query mutation, so the passwords never sit in its cache. On
 * success the session continues on a fresh access token: the one in the reply when the server
 * sends it, otherwise one from the refresh cookie.
 */
export function useChangePassword() {
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(false)

  const submit = useCallback(
    async (body: PasswordChange) => {
      setPending(true)
      try {
        const reply = await changePassword(body)
        if (reply?.access_token) setAccessToken(reply.access_token)
        else await refreshAccessToken()
        void queryClient.invalidateQueries({ queryKey: authMeKey })
      } finally {
        setPending(false)
        void invalidateSecurityActivity(queryClient)
      }
    },
    [queryClient],
  )
  return { submit, pending }
}

/** POST /me/email-change through step-up. */
export function useStartEmailChange() {
  const queryClient = useQueryClient()
  const stepUp = useStepUp()
  return useMutation({
    mutationFn: (newEmail: string) => stepUp.run((token) => startEmailChange(newEmail, token)),
    gcTime: 0,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKey }),
    onSettled: () => invalidateSecurityActivity(queryClient),
  })
}

export function useConfirmEmailChange() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: confirmEmailChange,
    onSuccess: async (user: UserOut) => {
      queryClient.setQueryData(authMeKey, user)
      updateLocalProfile({ email: user.email })
      await Promise.all([queryClient.invalidateQueries({ queryKey: profileKey }), invalidateOnboarding(queryClient)])
    },
    onSettled: () => invalidateSecurityActivity(queryClient),
  })
}

export function useCancelEmailChange() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: cancelEmailChange,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKey }),
    onSettled: () => invalidateSecurityActivity(queryClient),
  })
}

// --- Notifications (FR-24) ---

export function useNotificationPreferences() {
  const token = useAccessToken()
  return useQuery({
    queryKey: notificationPreferencesKey,
    queryFn: getNotificationPreferences,
    enabled: Boolean(token),
  })
}

/** The preferences with one switch changed. */
export function withPreference(
  preferences: NotificationPreferences,
  type: string,
  channel: ChannelKey,
  enabled: boolean,
): NotificationPreferences {
  return {
    ...preferences,
    groups: preferences.groups.map((group) => ({
      ...group,
      items: group.items.map((item) => {
        const setting = item.channels[channel]
        if (item.type !== type || !setting) return item
        return { ...item, channels: { ...item.channels, [channel]: { ...setting, enabled } } }
      }),
    })),
  }
}

function enabledIn(preferences: NotificationPreferences | undefined, type: string, channel: ChannelKey) {
  for (const group of preferences?.groups ?? []) {
    const item = group.items.find((entry) => entry.type === type)
    if (item) return item.channels[channel]?.enabled ?? false
  }
  return false
}

export const PREFERENCE_SAVE_DELAY_MS = 300

type SaverCallbacks = { onSaved: () => void; onError: (error: unknown) => void }

/**
 * Switches save on their own: the cache changes at once (optimistic), and 300 ms after the last
 * flip of a switch one PUT sends that switch's final value. A failed save puts the switch back.
 */
export function usePreferenceSaver({ onSaved, onError }: SaverCallbacks) {
  const queryClient = useQueryClient()
  const waiting = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; previous: boolean }>())
  const inFlight = useRef(0)
  const callbacks = useRef<SaverCallbacks>({ onSaved, onError })
  useEffect(() => {
    callbacks.current = { onSaved, onError }
  }, [onSaved, onError])

  return useCallback(
    (type: string, channel: ChannelKey, enabled: boolean) => {
      const id = `${type}:${channel}`
      const setLocal = (value: boolean) =>
        queryClient.setQueryData<NotificationPreferences>(notificationPreferencesKey, (current) =>
          current ? withPreference(current, type, channel, value) : current,
        )

      const earlier = waiting.current.get(id)
      // The value to go back to is the saved one from before this burst of flips.
      const previous = earlier ? earlier.previous : enabledIn(queryClient.getQueryData(notificationPreferencesKey), type, channel)
      if (earlier) clearTimeout(earlier.timer)
      void queryClient.cancelQueries({ queryKey: notificationPreferencesKey })
      setLocal(enabled)

      const timer = setTimeout(() => {
        waiting.current.delete(id)
        if (enabled === previous) return
        inFlight.current += 1
        updateNotificationPreferences([{ type, channel, enabled }])
          .then((saved) => {
            // Take the server's view only when no other switch is still on its way.
            if (inFlight.current === 1 && waiting.current.size === 0) {
              queryClient.setQueryData(notificationPreferencesKey, saved)
            }
            callbacks.current.onSaved()
          })
          .catch((error: unknown) => {
            if (!waiting.current.has(id)) setLocal(previous)
            callbacks.current.onError(error)
          })
          .finally(() => {
            inFlight.current -= 1
          })
      }, PREFERENCE_SAVE_DELAY_MS)
      waiting.current.set(id, { timer, previous })
    },
    [queryClient],
  )
}

/** GET /me/security-activity with Load more. */
export function useSecurityActivity() {
  const token = useAccessToken()
  return useInfiniteQuery({
    queryKey: securityActivityKey,
    queryFn: ({ pageParam }) => getSecurityActivity(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    enabled: Boolean(token),
  })
}

export function useNotificationLog() {
  const token = useAccessToken()
  return useInfiniteQuery({
    queryKey: notificationsKey,
    queryFn: ({ pageParam }) => getNotificationLog(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    enabled: Boolean(token),
  })
}

/** GET /notifications/unsubscribe: public, read-only. Never posts by itself (mail scanners open links). */
export function useUnsubscribePreview(token: string | null) {
  return useQuery({
    queryKey: unsubscribeKey,
    queryFn: () => previewUnsubscribe(token ?? ""),
    enabled: Boolean(token),
    retry: false,
    gcTime: 0,
  })
}

export function useConfirmUnsubscribe() {
  return useMutation({ mutationFn: confirmUnsubscribe, gcTime: 0 })
}

// --- Account closure (FR-25) ---

export function useClosure({ enabled = true }: { enabled?: boolean } = {}) {
  const token = useAccessToken()
  return useQuery({ queryKey: closureKey, queryFn: getClosure, enabled: enabled && Boolean(token), staleTime: 60_000 })
}

/**
 * POST /me/closure through step-up. The caller owns the Idempotency-Key (useIdempotencyKey): an
 * unconfirmed attempt is retried by the user with the same key, never resent silently.
 */
export function useRequestClosure() {
  const queryClient = useQueryClient()
  const stepUp = useStepUp()
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: ClosureBody; idempotencyKey: string }) =>
      stepUp.run((token) => requestClosure(body, idempotencyKey, token)),
    onSuccess: async (result) => {
      if (result.state === "closing") {
        queryClient.setQueryData<Closure>(closureKey, (current) =>
          current ? { ...current, state: "closing", request: result.request } : current,
        )
        await Promise.all([queryClient.invalidateQueries({ queryKey: closureKey }), invalidateOnboarding(queryClient)])
      }
    },
  })
}

export function useCancelClosure() {
  const queryClient = useQueryClient()
  const stepUp = useStepUp()
  return useMutation({
    mutationFn: () => stepUp.run((token) => cancelClosure(token)),
    onSuccess: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: closureKey }), invalidateOnboarding(queryClient)]),
  })
}
