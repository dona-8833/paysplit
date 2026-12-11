/**
 * Shared fetch wrapper for the PaySplit API.
 *
 * - Base URL comes from VITE_API_BASE_URL (through src/config/env.ts); every path is under /api/v1.
 * - Requests send cookies (`credentials: "include"`) so the HttpOnly refresh cookie travels.
 * - The access token lives only in this module's memory: never localStorage or sessionStorage.
 *   After a reload it is recovered with POST /auth/refresh, which reads the HttpOnly cookie.
 * - A 401 on an authenticated request triggers one refresh and one retry.
 */

import { getEnv } from "@/config/env"

const API_PREFIX = "/api/v1"

export function apiBaseUrl() {
  return `${getEnv().apiBaseUrl.replace(/\/+$/, "")}${API_PREFIX}`
}

/** Error code used when the request never reached the server or the reply was unreadable. */
export const NETWORK_ERROR = "NETWORK_ERROR"

/** 401 code for a wrong password on an already signed-in request (step-up, password change). */
export const INVALID_PASSWORD = "INVALID_PASSWORD"

/** Typed form of the backend error body `{"error": {"code", "message", "fields"}}`. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields: Record<string, string> | null
  /** Extra structured data, e.g. {action, reason_code, unlock_step} on ACTION_RESTRICTED. */
  readonly details: Record<string, unknown> | null
  /** Seconds to wait, from the Retry-After header (429 responses). */
  readonly retryAfter?: number
  /** The server's id for this request (X-Request-ID, or details.request_id): a support reference. */
  readonly requestId: string | null

  constructor(options: {
    status: number
    code: string
    message: string
    fields?: Record<string, string> | null
    details?: Record<string, unknown> | null
    retryAfter?: number
    requestId?: string | null
  }) {
    super(options.message)
    this.name = "ApiError"
    this.status = options.status
    this.code = options.code
    this.fields = options.fields ?? null
    this.details = options.details ?? null
    this.retryAfter = options.retryAfter
    this.requestId = options.requestId ?? null
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds))
  const date = Date.parse(header)
  if (Number.isNaN(date)) return undefined
  return Math.max(0, Math.ceil((date - Date.now()) / 1000))
}

type ErrorBody = { error?: { code?: unknown; message?: unknown; fields?: unknown; details?: unknown } }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value)

export async function toApiError(response: Response): Promise<ApiError> {
  let body: ErrorBody | null = null
  try {
    body = (await response.json()) as ErrorBody
  } catch {
    // Non-JSON error (proxy page, empty body): fall back to the status below.
  }
  const error = body?.error
  const fields = isRecord(error?.fields) ? (error.fields as Record<string, string>) : null
  const details = isRecord(error?.details) ? error.details : null
  const bodyRequestId = typeof details?.request_id === "string" ? details.request_id : null
  return new ApiError({
    status: response.status,
    code: typeof error?.code === "string" ? error.code : `HTTP_${response.status}`,
    message: typeof error?.message === "string" ? error.message : response.statusText || "Request failed",
    fields,
    details,
    retryAfter: parseRetryAfter(response.headers.get("Retry-After")),
    requestId: bodyRequestId ?? response.headers.get("X-Request-ID"),
  })
}

export type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown
  /** Sent as the Idempotency-Key header. Get it from useIdempotencyKey (lib/idempotency.ts). */
  idempotencyKey?: string
}

/** What /auth/login, /auth/refresh and /auth/verify-email return. */
export type SessionPayload = { access_token: string; token_type?: string; expires_in: number }

export type ApiClientOptions = {
  /** POST endpoint that trades the HttpOnly refresh cookie for a new access token. */
  refreshPath: string
  /** Path prefixes that must never trigger a refresh-and-retry themselves (sign-in, refresh...). */
  noRetry: readonly string[]
  /** 401 codes that mean a wrong credential on a live session: refreshing would not help. */
  noRefreshCodes: readonly string[]
  /** Called with every error response before the request's promise rejects. */
  onErrorResponse?: (error: ApiError) => void
}

/**
 * One API client: its own in-memory access token, its own refresh call and its own 401 handling.
 * The customer app and the admin console each build one, so their tokens never mix.
 */
export function createApiClient({ refreshPath, noRetry, noRefreshCodes, onErrorResponse }: ApiClientOptions) {
  let accessToken: string | null = null
  /**
   * Whether we've asked the server for a session since the page loaded (restoreSession), so
   * guards can tell "not signed in" from "not checked yet". Signing in or out also settles it.
   */
  let sessionChecked = false
  let refreshInFlight: Promise<SessionPayload | null> | null = null
  const tokenListeners = new Set<() => void>()
  const sessionLostListeners = new Set<() => void>()
  const sessionListeners = new Set<(session: SessionPayload) => void>()
  const refreshFailedListeners = new Set<(error: ApiError) => void>()

  const notify = () => tokenListeners.forEach((listener) => listener())

  function setAccessToken(token: string) {
    accessToken = token
    sessionChecked = true
    notify()
  }

  function clearAccessToken() {
    accessToken = null
    sessionChecked = true
    notify()
  }

  function markSessionChecked() {
    if (sessionChecked) return
    sessionChecked = true
    notify()
  }

  async function rawRequest<T>(
    path: string,
    { body, headers, idempotencyKey, ...init }: RequestOptions = {},
    withToken = true,
  ): Promise<T> {
    const requestHeaders = new Headers(headers)
    requestHeaders.set("Accept", "application/json")
    if (idempotencyKey) requestHeaders.set("Idempotency-Key", idempotencyKey)
    if (body !== undefined) requestHeaders.set("Content-Type", "application/json")
    if (withToken && accessToken) requestHeaders.set("Authorization", `Bearer ${accessToken}`)

    let response: Response
    try {
      response = await fetch(`${apiBaseUrl()}${path}`, {
        ...init,
        headers: requestHeaders,
        credentials: "include",
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new ApiError({
        status: 0,
        code: NETWORK_ERROR,
        message: "We couldn't reach PaySplit. Check your connection and try again.",
      })
    }

    if (!response.ok) {
      const error = await toApiError(response)
      onErrorResponse?.(error)
      throw error
    }
    if (response.status === 204) return undefined as T
    try {
      // 202 replies (e.g. "forgot password") may have no body at all.
      const text = await response.text()
      return (text ? JSON.parse(text) : undefined) as T
    } catch {
      throw new ApiError({
        status: response.status,
        code: NETWORK_ERROR,
        message: "The server sent a response we couldn't read.",
      })
    }
  }

  /**
   * Trades the HttpOnly refresh cookie for a new access token. Concurrent callers share one request:
   * the server rotates the refresh token on every call and treats a reused token as theft, so two
   * parallel refreshes would sign the user out. Resolves null when there is no valid session.
   */
  function refreshAccessToken(): Promise<SessionPayload | null> {
    refreshInFlight ??= (async () => {
      try {
        const session = await rawRequest<SessionPayload>(refreshPath, { method: "POST" }, false)
        setAccessToken(session.access_token)
        sessionListeners.forEach((listener) => listener(session))
        return session
      } catch (error) {
        if (isApiError(error) && error.status === 401) {
          clearAccessToken()
          refreshFailedListeners.forEach((listener) => listener(error))
          return null
        }
        throw error
      } finally {
        refreshInFlight = null
        markSessionChecked()
      }
    })()
    return refreshInFlight
  }

  /**
   * Calls `${apiBaseUrl()}${path}` and returns the parsed JSON body, or throws an ApiError.
   * A 401 with an access token attached refreshes the session once and retries.
   */
  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const hadToken = Boolean(accessToken)
    try {
      return await rawRequest<T>(path, options)
    } catch (error) {
      // A wrong password or code on a live session is a 401 too, but the session is fine:
      // refreshing and resending would only spend a second attempt.
      const retryable =
        hadToken &&
        isApiError(error) &&
        error.status === 401 &&
        !noRefreshCodes.includes(error.code) &&
        !noRetry.some((route) => path.startsWith(route))
      if (!retryable) throw error
      const session = await refreshAccessToken().catch(() => null)
      if (!session) {
        clearAccessToken()
        sessionLostListeners.forEach((listener) => listener())
        throw error
      }
      return rawRequest<T>(path, options)
    }
  }

  const subscribe = <T,>(set: Set<T>, listener: T) => {
    set.add(listener)
    return () => {
      set.delete(listener)
    }
  }

  return {
    getAccessToken: () => accessToken,
    setAccessToken,
    clearAccessToken,
    isSessionChecked: () => sessionChecked,
    /** For tests: forget the token and whether the session was checked. */
    resetSession() {
      accessToken = null
      sessionChecked = false
      refreshInFlight = null
      notify()
    },
    /** Subscribe to token changes (for useSyncExternalStore). Returns an unsubscribe function. */
    subscribeAccessToken: (listener: () => void) => subscribe(tokenListeners, listener),
    /**
     * Called when a signed-in request got a 401 and the refresh failed: the session is gone.
     */
    onSessionLost: (listener: () => void) => subscribe(sessionLostListeners, listener),
    /** Called whenever a refresh produces a new session. */
    onSessionRefreshed: (listener: (session: SessionPayload) => void) => subscribe(sessionListeners, listener),
    /** Called with the 401 when a refresh is refused (e.g. SESSION_EXPIRED). */
    onRefreshFailed: (listener: (error: ApiError) => void) => subscribe(refreshFailedListeners, listener),
    refreshAccessToken,
    /** On first load: recover the session from the refresh cookie. Network trouble counts as signed out. */
    async restoreSession() {
      if (accessToken) {
        markSessionChecked()
        return
      }
      try {
        await refreshAccessToken()
      } catch {
        markSessionChecked()
      }
    },
    request,
    api: {
      get: <T,>(path: string, init?: RequestOptions) => request<T>(path, { ...init, method: "GET" }),
      post: <T,>(path: string, body?: unknown, init?: RequestOptions) => request<T>(path, { ...init, method: "POST", body }),
      put: <T,>(path: string, body?: unknown, init?: RequestOptions) => request<T>(path, { ...init, method: "PUT", body }),
      patch: <T,>(path: string, body?: unknown, init?: RequestOptions) => request<T>(path, { ...init, method: "PATCH", body }),
      delete: <T,>(path: string, init?: RequestOptions) => request<T>(path, { ...init, method: "DELETE" }),
    },
  }
}

export type ApiClient = ReturnType<typeof createApiClient>

/** 403 code the backend uses when onboarding (KYC, salary account...) blocks an action. */
export const ACTION_RESTRICTED = "ACTION_RESTRICTED"

export function isActionRestricted(error: unknown): error is ApiError {
  return isApiError(error) && error.code === ACTION_RESTRICTED
}

const restrictionListeners = new Set<(error: ApiError) => void>()

/**
 * Called for every ACTION_RESTRICTED response, before the request's promise rejects.
 * The app registers one listener that refreshes onboarding state and shows the server's message.
 */
export function onActionRestricted(listener: (error: ApiError) => void) {
  restrictionListeners.add(listener)
  return () => {
    restrictionListeners.delete(listener)
  }
}

/** The customer app's client: /auth/refresh and the customer access token. */
const customer = createApiClient({
  refreshPath: "/auth/refresh",
  noRetry: ["/auth/login", "/auth/refresh", "/auth/logout", "/auth/register", "/auth/verify-email"],
  noRefreshCodes: [INVALID_PASSWORD],
  onErrorResponse: (error) => {
    if (error.code === ACTION_RESTRICTED) restrictionListeners.forEach((listener) => listener(error))
  },
})

export const {
  getAccessToken,
  setAccessToken,
  clearAccessToken,
  isSessionChecked,
  resetSession,
  subscribeAccessToken,
  onSessionLost,
  onSessionRefreshed,
  refreshAccessToken,
  restoreSession,
  api,
} = customer

export const apiRequest = customer.request
