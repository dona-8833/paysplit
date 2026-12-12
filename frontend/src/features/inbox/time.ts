/** "Just now", "5m ago", "3h ago", "Yesterday", else "12 Dec": when a notification arrived. */
export function arrivedAgo(value: string, now = new Date(), timeZone = "Africa/Lagos") {
  const at = new Date(value)
  const seconds = Math.max(0, (now.getTime() - at.getTime()) / 1000)
  if (seconds < 60) return "Just now"
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`
  if (seconds < 2 * 86_400) return "Yesterday"
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(at)
}
