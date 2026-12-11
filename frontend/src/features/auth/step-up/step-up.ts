import { createContext, useContext } from "react"

import { api, isApiError } from "@/lib/api-client"

/** 403 code for requests that need the password confirmed first. */
export const STEP_UP_REQUIRED = "STEP_UP_REQUIRED"

/** The header a protected request carries the step-up token in. */
export const STEP_UP_HEADER = "X-Step-Up-Token"

/** POST /auth/step-up reply. The token is single-use and short-lived. */
export type StepUpGrant = { step_up_token: string; expires_in: number }

/** POST /auth/step-up. 401 INVALID_PASSWORD; 429 RATE_LIMITED with Retry-After. */
export function requestStepUp(password: string) {
  return api.post<StepUpGrant>("/auth/step-up", { password })
}

/** Request options with the step-up header when there is a token. */
export function withStepUp(token: string | undefined, headers: Record<string, string> = {}) {
  return { headers: token ? { ...headers, [STEP_UP_HEADER]: token } : headers }
}

export function isStepUpRequired(error: unknown) {
  return isApiError(error) && error.status === 403 && error.code === STEP_UP_REQUIRED
}

/** Thrown by `run` when the person closes "Confirm it's you". Callers ignore it quietly. */
export class StepUpCancelled extends Error {
  constructor() {
    super("Step-up cancelled")
    this.name = "StepUpCancelled"
  }
}

export function isStepUpCancelled(error: unknown): boolean {
  return error instanceof StepUpCancelled
}

export type StepUp = {
  /**
   * Calls `fn()`; if the server answers 403 STEP_UP_REQUIRED, asks for the password, then calls
   * `fn(token)` once more. The token is handed straight to `fn` and never kept anywhere else.
   * Rejects with StepUpCancelled when the person closes the dialog.
   */
  run: <T>(fn: (stepUpToken?: string) => Promise<T>) => Promise<T>
}

export const StepUpContext = createContext<StepUp | null>(null)

export function useStepUp(): StepUp {
  const context = useContext(StepUpContext)
  if (!context) throw new Error("useStepUp must be used inside StepUpProvider")
  return context
}
