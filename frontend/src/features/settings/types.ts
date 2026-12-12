/** Types for the FR-24 notification and FR-25 account settings API. */

export type { PendingEmailChange, ProfileOut } from "@/features/onboarding/kyc-types"

/** PATCH /me/profile body: only what changed. `phone` is E.164 (the server normalises it again). */
export type ProfilePatch = { first_name?: string; last_name?: string; phone?: string }

/** PUT /auth/password body. */
export type PasswordChange = { current_password: string; new_password: string; confirm_password: string }

/** POST /me/email-change reply (202). */
export type EmailChangeStarted = { new_email_masked: string; expires_at: string }

// --- Notifications (FR-24) ---

/** "in_app", "email" or "sms" today; the server may add more. */
export type ChannelKey = "in_app" | "email" | "sms" | (string & {})

export type NotificationChannelInfo = { key: ChannelKey; label: string; available: boolean }

export type ChannelSetting = {
  enabled: boolean
  locked: boolean
  available: boolean
  /** Why it's locked, e.g. "Required for your account's security and service." */
  reason?: string | null
}

export type NotificationItem = {
  type: string
  label: string
  description: string
  mandatory: boolean
  /** Keyed by channel; a channel the type is never sent on may be missing. */
  channels: Record<string, ChannelSetting | undefined>
}

export type NotificationGroup = { category: string; label: string; mandatory: boolean; items: NotificationItem[] }

/** GET and PUT /me/notification-preferences. */
export type NotificationPreferences = { channels: NotificationChannelInfo[]; groups: NotificationGroup[] }

export type PreferenceUpdate = { type: string; channel: ChannelKey; enabled: boolean }

/** sent, queued, failed or suppressed (turned off by a preference or account state); may grow. */
export type NotificationStatus = "sent" | "queued" | "failed" | "suppressed" | (string & {})

export type NotificationLogItem = {
  id: string
  type: string
  type_label: string
  channel: ChannelKey
  status: NotificationStatus
  created_at: string
  sent_at: string | null
}

export type NotificationLogPage = { items: NotificationLogItem[]; next_cursor: string | null }

/** GET /notifications/unsubscribe?token=… */
export type UnsubscribePreview = { type_label: string; channel: ChannelKey; enabled: boolean }

/** POST /notifications/unsubscribe?token=… */
export type UnsubscribeResult = { type_label: string; enabled: false }

// --- Account closure (FR-25) ---

export type ClosureState = "open" | "closing" | "closed"

export type ClosureLink = { kind: string; id?: string | null }

export type ClosureBlocker = { code: string; message: string; link: ClosureLink | null }

export type ClosureRequest = { id: string; status: string; requested_at: string; reason_code: string }

export type Closure = {
  state: ClosureState
  can_close_now: boolean
  requires_support: boolean
  blockers: ClosureBlocker[]
  balances: {
    salary_account_minor: number
    wallets_total_minor: number
    wallets: { id: string; name: string; balance_minor: number }[]
  }
  consequences: string[]
  retention_note: string | null
  request: ClosureRequest | null
}

export const CLOSURE_REASONS = [
  { value: "not_using", label: "Not using it" },
  { value: "switching", label: "Switching to another service" },
  { value: "fees_or_limits", label: "Fees or limits" },
  { value: "privacy", label: "Privacy" },
  { value: "other", label: "Other" },
] as const

export type ClosureReason = (typeof CLOSURE_REASONS)[number]["value"]

export type ClosureBody = { reason_code: ClosureReason; reason_text?: string; confirm_text: "CLOSE" }

export type ClosureResult = { state: "closed" } | { state: "closing"; request: ClosureRequest }

// --- Security activity (FR-26) ---

export type SecurityOutcome = "success" | "denied" | "failed" | (string & {})

export type SecurityActivityItem = {
  id: string
  action: string
  label: string
  category: string
  outcome: SecurityOutcome
  at: string
  ip_masked: string | null
  device: string | null
}

/** GET /me/security-activity?cursor&limit. */
export type SecurityActivityPage = { items: SecurityActivityItem[]; next_cursor: string | null }
