import { Bell, KeyRound, Landmark, ShieldCheck, UserRound, UserX, type LucideIcon } from "lucide-react"

export type SettingsSectionKey = "profile" | "verification" | "salary-account" | "notifications" | "security" | "close-account"

export type SettingsSectionInfo = { key: SettingsSectionKey; label: string; description: string; icon: LucideIcon }

/** The settings sections, in nav order. Each lives at /settings/<key>. */
export const SETTINGS_SECTIONS: SettingsSectionInfo[] = [
  { key: "profile", label: "Profile", description: "Name, email and phone number", icon: UserRound },
  { key: "verification", label: "Verification", description: "Your identity verification status", icon: ShieldCheck },
  { key: "salary-account", label: "Salary account", description: "Account details and expected salary day", icon: Landmark },
  { key: "notifications", label: "Notifications", description: "Which emails you get", icon: Bell },
  { key: "security", label: "Security", description: "Password and sign-in email", icon: KeyRound },
  { key: "close-account", label: "Close account", description: "Close your PaySplit account", icon: UserX },
]

export function settingsPath(key: SettingsSectionKey) {
  return `/settings/${key}`
}

/** Where links to the salary day land (dashboard attention items, "Set your salary day"). */
export const SALARY_SCHEDULE_PATH = `${settingsPath("salary-account")}#salary-schedule`
