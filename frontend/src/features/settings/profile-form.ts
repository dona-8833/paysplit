import type { Profile } from "@/lib/profile"

/** The salary part of the profile, as text while it is being edited. */
export type ProfileDraft = {
  employer: string
  /** Digits only. */
  monthlySalary: string
  payday: string
}

export type ProfileErrors = Partial<Record<keyof ProfileDraft, string>>

export function toDraft(profile: Profile): ProfileDraft {
  return {
    employer: profile.employer,
    monthlySalary: String(profile.monthlySalary),
    payday: String(profile.payday),
  }
}

export function fromDraft(draft: ProfileDraft): Partial<Profile> {
  return {
    employer: draft.employer.trim(),
    monthlySalary: Number(draft.monthlySalary),
    payday: Number(draft.payday),
  }
}

export function validateProfile(draft: ProfileDraft): ProfileErrors {
  const errors: ProfileErrors = {}
  if (!draft.employer.trim()) errors.employer = "Enter your employer"
  if (!Number(draft.monthlySalary)) errors.monthlySalary = "Enter your monthly salary"
  return errors
}

/** New password rules: 8+ characters with a letter and a number, and different from the current one. */
export function validatePasswordChange(current: string, next: string, confirm: string) {
  const errors: { current?: string; next?: string; confirm?: string } = {}
  if (!current) errors.current = "Enter your current password"
  if (next.length < 8 || !/[a-z]/i.test(next) || !/\d/.test(next)) errors.next = "Use 8 or more characters with a letter and a number"
  else if (next === current) errors.next = "Choose a password you haven't used here"
  if (confirm !== next) errors.confirm = "Passwords don't match"
  return errors
}

const monthYear = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" })

/** "January 2024". */
export function formatMemberSince(iso: string) {
  return monthYear.format(new Date(iso))
}

/** "24.04.2024". */
export function formatDotDate(iso: string) {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${pad(date.getUTCDate())}.${pad(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`
}
