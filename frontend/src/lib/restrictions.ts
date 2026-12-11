import { lockedActionMessage, reasonMessage } from "@/features/onboarding/copy"
import { stepPath } from "@/features/onboarding/step-routes"
import { ACTIONS, STEP_KEYS, type Action, type StepKey } from "@/features/onboarding/types"
import { settingsPath } from "@/features/settings/sections"

import { isApiError } from "./api-client"

/** The error codes FR-06 explains to people instead of a generic failure. */
export const RESTRICTION_CODES = [
  "ACTION_RESTRICTED",
  "LIMIT_EXCEEDED",
  "INSUFFICIENT_FUNDS",
  "AUTHORISATION_REQUIRED",
] as const
export type RestrictionCode = (typeof RESTRICTION_CODES)[number]

/** What the user can do next. Amounts are kobo; dates are server ISO strings, formatted by the UI. */
export type NextStep =
  | { kind: "unlock"; to: string; label: string }
  | { kind: "limit_resets"; resetsAt: string }
  | { kind: "available"; availableMinor: number }
  | { kind: "confirm_identity" }

export type Restriction = { code: RestrictionCode; message: string; next: NextStep | null }

/** Reason code while a closure request waits on support: money can't move out (FR-25). */
export const ACCOUNT_CLOSING = "ACCOUNT_CLOSING"

type RestrictionInput = { code: string; message?: string | null; details?: Record<string, unknown> | null }

const FALLBACK_MESSAGES: Record<RestrictionCode, string> = {
  ACTION_RESTRICTED: "This isn't available yet.",
  LIMIT_EXCEEDED: "This amount is over your limit.",
  INSUFFICIENT_FUNDS: "There isn't enough money available for this.",
  AUTHORISATION_REQUIRED: "Confirm it's you to continue.",
}

function isRestrictionCode(code: string): code is RestrictionCode {
  return (RESTRICTION_CODES as readonly string[]).includes(code)
}

function asStep(value: unknown): StepKey | null {
  return typeof value === "string" && (STEP_KEYS as readonly string[]).includes(value) ? (value as StepKey) : null
}

function asAction(value: unknown): Action | null {
  return typeof value === "string" && (ACTIONS as readonly string[]).includes(value) ? (value as Action) : null
}

function asString(value: unknown) {
  return typeof value === "string" && value ? value : null
}

function asInteger(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : null
}

/**
 * Turns a restriction (an API error, or a capability the server denied) into one short message
 * and the next step. Returns null for any other error, which callers show their own way.
 */
export function describeRestriction(input: RestrictionInput | unknown): Restriction | null {
  const source: RestrictionInput | null = isApiError(input)
    ? { code: input.code, message: input.message, details: input.details }
    : input && typeof input === "object" && "code" in input && typeof input.code === "string"
      ? (input as RestrictionInput)
      : null
  if (!source || !isRestrictionCode(source.code)) return null
  const details = source.details ?? {}
  const serverMessage = asString(source.message)

  switch (source.code) {
    case "ACTION_RESTRICTED": {
      const step = asStep(details.unlock_step)
      const action = asAction(details.action)
      const reasonCode = asString(details.reason_code)
      const message = action
        ? lockedActionMessage(action, { reason_code: reasonCode, message: serverMessage, unlock_step: step })
        : reasonMessage(reasonCode, serverMessage)
      return {
        code: source.code,
        message,
        next: step
          ? { kind: "unlock", to: stepPath(step), label: "How to unlock" }
          : reasonCode === ACCOUNT_CLOSING
            ? { kind: "unlock", to: settingsPath("close-account"), label: "View closure request" }
            : null,
      }
    }
    case "LIMIT_EXCEEDED": {
      const resetsAt = asString(details.resets_at)
      return {
        code: source.code,
        message: serverMessage ?? FALLBACK_MESSAGES.LIMIT_EXCEEDED,
        next: resetsAt ? { kind: "limit_resets", resetsAt } : null,
      }
    }
    case "INSUFFICIENT_FUNDS": {
      const available = asInteger(details.available_minor)
      return {
        code: source.code,
        message: serverMessage ?? FALLBACK_MESSAGES.INSUFFICIENT_FUNDS,
        next: available === null ? null : { kind: "available", availableMinor: available },
      }
    }
    case "AUTHORISATION_REQUIRED":
      return {
        code: source.code,
        message: serverMessage ?? FALLBACK_MESSAGES.AUTHORISATION_REQUIRED,
        next: { kind: "confirm_identity" },
      }
  }
}
