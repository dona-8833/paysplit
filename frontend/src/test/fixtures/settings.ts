import type { Closure, NotificationLogItem, NotificationPreferences } from "@/features/settings/types"

/** In-app and email; a mandatory security group and an optional money group, as the contract describes. */
export function makePreferences(overrides: Partial<NotificationPreferences> = {}): NotificationPreferences {
  return {
    channels: [
      { key: "in_app", label: "In-app", available: true },
      { key: "email", label: "Email", available: true },
      { key: "sms", label: "SMS", available: false },
    ],
    groups: [
      {
        category: "security",
        label: "Account and security",
        mandatory: true,
        items: [
          {
            type: "security_alert",
            label: "Security alerts",
            description: "Changes and alerts about account security.",
            mandatory: true,
            channels: { email: { enabled: true, locked: true, available: true } },
          },
        ],
      },
      {
        category: "transactional",
        label: "Money updates",
        mandatory: false,
        items: [
          {
            type: "salary_received",
            label: "Salary received",
            description: "When your salary lands in your salary account.",
            mandatory: false,
            channels: {
              in_app: { enabled: true, locked: false, available: true },
              email: { enabled: true, locked: false, available: true },
            },
          },
        ],
      },
    ],
    ...overrides,
  }
}

export function makeNotificationLogItem(overrides: Partial<NotificationLogItem> = {}): NotificationLogItem {
  return {
    id: "n1",
    type: "salary_received",
    type_label: "Salary received",
    channel: "email",
    status: "sent",
    created_at: "2026-12-01T09:00:00Z",
    sent_at: "2026-12-01T09:00:05Z",
    ...overrides,
  }
}

/** Open, nothing in the way, no money left. */
export function makeClosure(overrides: Partial<Closure> = {}): Closure {
  return {
    state: "open",
    can_close_now: true,
    requires_support: false,
    blockers: [],
    balances: { salary_account_minor: 0, wallets_total_minor: 0, wallets: [] },
    consequences: ["You'll be signed out everywhere.", "Your split rules stop."],
    retention_note: "We keep transaction records for six years, as the law requires.",
    request: null,
    ...overrides,
  }
}
