import { createContext, useContext } from "react"

import { isApiError } from "@/lib/api-client"

export const ADMIN_STEP_UP_REQUIRED = "ADMIN_STEP_UP_REQUIRED"

export function isAdminStepUpRequired(error: unknown) {
  return isApiError(error) && error.status === 403 && error.code === ADMIN_STEP_UP_REQUIRED
}

/** Thrown by `run` when the admin closes the step-up dialog. Callers ignore it quietly. */
export class AdminStepUpCancelled extends Error {
  constructor() {
    super("Step-up cancelled")
    this.name = "AdminStepUpCancelled"
  }
}

export const isAdminStepUpCancelled = (error: unknown) => error instanceof AdminStepUpCancelled

export type AdminStepUp = {
  /**
   * Calls `fn()`; on 403 ADMIN_STEP_UP_REQUIRED asks for the password and an authenticator code
   * (POST /admin/auth/step-up), then calls `fn(token)` once more. The token is single-use: it is
   * held in memory only for that retry.
   */
  run: <T>(fn: (stepUpToken?: string) => Promise<T>) => Promise<T>
}

export const AdminStepUpContext = createContext<AdminStepUp | null>(null)

export function useAdminStepUp() {
  const context = useContext(AdminStepUpContext)
  if (!context) throw new Error("useAdminStepUp must be used inside AdminStepUpProvider")
  return context
}
