const monthYear = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" })

/** "January 2024", for "Member since" on the profile card. */
export function formatMemberSince(iso: string) {
  return monthYear.format(new Date(iso))
}
