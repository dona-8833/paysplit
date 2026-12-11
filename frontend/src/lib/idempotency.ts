import { useCallback, useMemo, useRef } from "react"

import { isApiError, NETWORK_ERROR } from "./api-client"

/**
 * One Idempotency-Key per intent (FR-28). An intent starts when the user opens a confirmation, and
 * every retry of it sends the same key, so the server runs it at most once. The key is replaced
 * after success, after a definite refusal, or when what is being confirmed changes.
 */

/** A fresh key. Prefer useIdempotencyKey in components. */
export function newIdempotencyKey() {
  return crypto.randomUUID()
}

/** Shown when a money request may or may not have reached the server. */
export const UNCONFIRMED_MESSAGE = "We couldn't confirm this went through. Check your history before trying again."

/**
 * The request's outcome is unknown: it never got an answer (network) or the server failed midway
 * (5xx). Retry with the same key so it can't run twice.
 */
export function isUnconfirmed(error: unknown) {
  return isApiError(error) && (error.code === NETWORK_ERROR || error.status === 0 || error.status >= 500)
}

export type IdempotencyKey = {
  /** Starts a new intent (e.g. a confirmation dialog opened): a fresh key. */
  start(): void
  /** The key to send now: the current intent's, or a new one if none has started. */
  current(): string
  /**
   * Call after the request settles. Success or a definite refusal ends the intent; an unknown
   * outcome keeps the key for the retry.
   */
  settle(error?: unknown): void
}

/**
 * @param inputs What the intent is about (amount, preview token, form body). When they change the
 *   next request gets a new key: the same key with different inputs would be refused as reused.
 */
export function useIdempotencyKey(inputs: readonly unknown[] = []): IdempotencyKey {
  const signature = JSON.stringify(inputs)
  const intent = useRef<{ signature: string; key: string } | null>(null)
  return useMemo<IdempotencyKey>(
    () => ({
      start() {
        intent.current = { signature, key: newIdempotencyKey() }
      },
      current() {
        if (intent.current?.signature !== signature) intent.current = { signature, key: newIdempotencyKey() }
        return intent.current.key
      },
      settle(error?: unknown) {
        if (error === undefined || !isUnconfirmed(error)) intent.current = null
      },
    }),
    [signature],
  )
}

/**
 * Runs one request at a time: a second call while the first is in flight is ignored. The confirm
 * button is disabled too, but only after React re-renders; this closes the gap between two clicks.
 */
export function useSingleFlight() {
  const busy = useRef(false)
  return useCallback(async (fn: () => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    try {
      await fn()
    } finally {
      busy.current = false
    }
  }, [])
}
