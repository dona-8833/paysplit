import { DEMO_USER } from "@/config/constants"
import { createStore } from "@/lib/store"

/**
 * The signed-in user's profile and preferences, shared by the header, dashboard and settings.
 * Placeholder (from the design) until the profile API exists; changes reset on reload.
 */

export type NotificationChannel = "push" | "sms" | "email"

export const NOTIFICATION_CHANNELS: { value: NotificationChannel; label: string }[] = [
  { value: "push", label: "Push Notifications" },
  { value: "sms", label: "SMS Alerts" },
  { value: "email", label: "Email Notifications" },
]

export const NOTIFICATION_EVENTS = [
  { id: "salary", label: "When my salary arrives" },
  { id: "split", label: "When a split rule moves money" },
  { id: "failed", label: "When a split fails or funds run short" },
  { id: "summary", label: "Monthly summary of my splits" },
] as const

export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number]["id"]

export type Profile = {
  firstName: string
  lastName: string
  email: string
  countryCode: string
  phone: string
  employer: string
  /** Naira. */
  monthlySalary: number
  /** Day of the month. */
  payday: number
  avatarUrl: string
  tier: string
  accountId: string
  /** ISO date. */
  memberSince: string
  /** ISO date. */
  passwordUpdatedAt: string
  notifications: Record<NotificationChannel, Record<NotificationEvent, boolean>>
}

export const COUNTRY_CODES = ["+234", "+1", "+44", "+233", "+254"] as const

const INITIAL_PROFILE: Profile = {
  firstName: DEMO_USER.firstName,
  lastName: "Clarke",
  email: "paulclarke@gmail.com",
  countryCode: "+234",
  phone: "8035674567",
  employer: "Talent Nation",
  monthlySalary: 850_000,
  payday: 28,
  avatarUrl: DEMO_USER.avatarUrl,
  tier: DEMO_USER.tier,
  accountId: "USER0842196",
  memberSince: "2024-01-15",
  passwordUpdatedAt: "2024-04-24",
  notifications: {
    push: { salary: true, split: true, failed: true, summary: false },
    sms: { salary: true, split: false, failed: true, summary: false },
    email: { salary: false, split: true, failed: true, summary: true },
  },
}

const store = createStore(INITIAL_PROFILE)

export const useProfile = store.use
export const resetProfile = () => store.reset()

export function updateProfile(patch: Partial<Profile>) {
  store.set((profile) => ({ ...profile, ...patch }))
}

export function setNotification(channel: NotificationChannel, event: NotificationEvent, enabled: boolean) {
  store.set((profile) => ({
    ...profile,
    notifications: { ...profile.notifications, [channel]: { ...profile.notifications[channel], [event]: enabled } },
  }))
}

export function fullName(profile: Pick<Profile, "firstName" | "lastName">) {
  return `${profile.firstName} ${profile.lastName}`.trim()
}
