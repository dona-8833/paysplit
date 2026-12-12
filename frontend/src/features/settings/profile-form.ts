const monthYear = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" })

/** "January 2024", for "Member since" on the profile card. */
export function formatMemberSince(iso: string) {
  return monthYear.format(new Date(iso))
}

/** The Account ID customers quote to support: "USER" and the first 8 hex digits of their id. */
export function accountId(userId: string) {
  return `USER${userId.replace(/-/g, "").slice(0, 8).toUpperCase()}`
}
