import type { QueryClient } from "@tanstack/react-query"

import { isApiError } from "@/lib/api-client"
import { clearAdminCache } from "@/lib/query-client"

import type { AdminMe, AdminSession, TokenPair } from "../auth/schemas"
import { forgetInstructionNumbers } from "../payins/api"
import { adminClient } from "./admin-api-client"
import { adminKeys } from "./keys"

/**
 * The admin session (FR-29). The access token lives only in adminClient's memory; after a reload it
 * is restored once with POST /admin/auth/refresh (HttpOnly cookie). This module schedules the silent
 * refresh, tracks activity for the idle timeout and keeps tabs in step with a BroadcastChannel that
 * carries only "activity" and "signed-out" events, never a token.
 */

export const ADMIN_SIGN_IN_PATH = "/admin/sign-in"

export type SignOutReason = "idle" | "expired" | "signed_out"

const DEFAULT_IDLE_MINUTES = 30
let idleMinutes = DEFAULT_IDLE_MINUTES

/** The message the sign-in page shows for `?reason=`. */
export function signOutMessage(reason: string | null) {
  if (reason === "idle") return `You were signed out after ${idleMinutes} minutes without activity.`
  if (reason === "expired") return "Your session ended. Please sign in again."
  if (reason === "mfa_expired") return "That took too long. Please sign in again."
  return null
}

let lastReason: SignOutReason | null = null

/** Why the last session ended, for the redirect to the sign-in page. Cleared when a session starts. */
export function lastSignOutReason() {
  return lastReason
}

/** Where to send someone whose session just ended. */
export function signInPath(reason: SignOutReason | null = lastReason) {
  return reason && reason !== "signed_out" ? `${ADMIN_SIGN_IN_PATH}?reason=${reason}` : ADMIN_SIGN_IN_PATH
}

// ---- Cross-tab events -----------------------------------------------------------------------

type TabEvent = { type: "activity" } | { type: "signed-out"; reason: SignOutReason }

const CHANNEL_NAME = "paysplit-admin-session"
let channel: BroadcastChannel | null = null
const tabListeners = new Set<(event: TabEvent) => void>()

function getChannel() {
  if (channel || typeof BroadcastChannel === "undefined") return channel
  channel = new BroadcastChannel(CHANNEL_NAME)
  channel.onmessage = (message: MessageEvent<unknown>) => {
    const data = message.data as Partial<TabEvent> | null
    if (data?.type === "activity") tabListeners.forEach((listener) => listener({ type: "activity" }))
    else if (data?.type === "signed-out") {
      const reason = data.reason === "idle" || data.reason === "expired" ? data.reason : "signed_out"
      tabListeners.forEach((listener) => listener({ type: "signed-out", reason }))
    }
  }
  return channel
}

function broadcast(event: TabEvent) {
  getChannel()?.postMessage(event)
}

/** Listen for events from the admin's other tabs. Returns an unsubscribe function. */
export function onOtherTab(listener: (event: TabEvent) => void) {
  getChannel()
  tabListeners.add(listener)
  return () => {
    tabListeners.delete(listener)
  }
}

// ---- Activity and the silent refresh --------------------------------------------------------

let lastActivityAt = Date.now()
let lastBroadcastAt = 0
const activityListeners = new Set<() => void>()

/** Records activity here, and (at most every 15 s) tells the other tabs. */
export function recordActivity({ fromOtherTab = false } = {}) {
  lastActivityAt = Date.now()
  activityListeners.forEach((listener) => listener())
  if (!fromOtherTab && lastActivityAt - lastBroadcastAt > 15_000) {
    lastBroadcastAt = lastActivityAt
    broadcast({ type: "activity" })
  }
}

export function lastActivity() {
  return lastActivityAt
}

export function onActivity(listener: () => void) {
  activityListeners.add(listener)
  return () => {
    activityListeners.delete(listener)
  }
}

let refreshTimer: number | undefined
let tokenIssuedAt = 0

/**
 * Refreshes a minute before the token expires, but only if the admin did something since it was
 * issued: an idle console is left to the idle timeout, not kept alive by its own timer.
 */
function scheduleRefresh(expiresIn: number) {
  window.clearTimeout(refreshTimer)
  tokenIssuedAt = Date.now()
  const delay = Math.max(5, expiresIn - 60) * 1000
  refreshTimer = window.setTimeout(() => {
    if (lastActivityAt < tokenIssuedAt) return
    void adminClient.refreshAccessToken().catch(() => undefined)
  }, delay)
}

/** True from a session's start (sign-in or restore) until it ends, so automatic sign-outs run once. */
let sessionActive = false

adminClient.onSessionRefreshed((session) => {
  sessionActive = true
  scheduleRefresh(session.expires_in)
})

// ---- Starting and ending a session ----------------------------------------------------------

/** Stores a fresh session: token in memory, the admin in the cache, refresh scheduled. */
export function startAdminSession(queryClient: QueryClient, session: AdminSession | TokenPair) {
  lastReason = null
  sessionActive = true
  adminClient.setAccessToken(session.access_token)
  scheduleRefresh(session.expires_in)
  recordActivity({ fromOtherTab: true })
  if ("admin" in session) queryClient.setQueryData<AdminMe>(adminKeys.me, session.admin)
}

/** Remembers the idle timeout so the sign-in page can say how long it was. */
export function rememberIdleTimeout(seconds: number) {
  idleMinutes = Math.max(1, Math.round(seconds / 60))
}

const signedOutListeners = new Set<(reason: SignOutReason) => void>()

/** Called after every admin sign-out, from this tab or another. */
export function onAdminSignedOut(listener: (reason: SignOutReason) => void) {
  signedOutListeners.add(listener)
  return () => {
    signedOutListeners.delete(listener)
  }
}

const stepUpResetters = new Set<() => void>()

/** Lets the step-up provider forget its token when the session ends. */
export function onAdminSessionCleared(listener: () => void) {
  stepUpResetters.add(listener)
  return () => {
    stepUpResetters.delete(listener)
  }
}

/**
 * Ends the admin session: tells the server (unless the session is already gone), then forgets the
 * admin token, the admin cache namespace and any step-up token, and tells the other tabs. The
 * customer session, if any, is untouched.
 */
export async function signOutAdmin(
  queryClient: QueryClient,
  reason: SignOutReason,
  { callServer = true, fromOtherTab = false }: { callServer?: boolean; fromOtherTab?: boolean } = {},
) {
  const wasActive = sessionActive
  sessionActive = false
  // Session loss, idle and other tabs can all report the same ending: act on the first.
  if (!wasActive && reason !== "signed_out") return
  if (callServer && adminClient.getAccessToken()) {
    await adminClient.api.post("/admin/auth/sign-out").catch(() => undefined)
  }
  window.clearTimeout(refreshTimer)
  lastReason = reason
  adminClient.clearAccessToken()
  clearAdminCache(queryClient)
  stepUpResetters.forEach((reset) => reset())
  forgetInstructionNumbers()
  if (!fromOtherTab) broadcast({ type: "signed-out", reason })
  signedOutListeners.forEach((listener) => listener(reason))
}

/**
 * Wires the admin client's session events to sign-out: a refused refresh (idle or absolute expiry)
 * or a 401 that refreshing couldn't fix ends the session with "Your session ended".
 */
export function handleAdminSessionLoss(queryClient: QueryClient) {
  const offLost = adminClient.onSessionLost(() => void signOutAdmin(queryClient, "expired", { callServer: false }))
  const offRefused = adminClient.onRefreshFailed((error) => {
    // Only a session that was live: the first restore after a reload also gets 401 when signed out.
    if (isApiError(error) && error.code === "SESSION_EXPIRED") void signOutAdmin(queryClient, "expired", { callServer: false })
  })
  const offTabs = onOtherTab((event) => {
    if (event.type === "activity") recordActivity({ fromOtherTab: true })
    else void signOutAdmin(queryClient, event.reason, { callServer: false, fromOtherTab: true })
  })
  return () => {
    offLost()
    offRefused()
    offTabs()
  }
}

/** For tests: forget timers, reasons and activity. */
export function resetAdminSessionState() {
  window.clearTimeout(refreshTimer)
  lastReason = null
  sessionActive = false
  idleMinutes = DEFAULT_IDLE_MINUTES
  lastActivityAt = Date.now()
  lastBroadcastAt = 0
}
