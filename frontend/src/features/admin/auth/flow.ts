let hashToken: { path: string; token: string } | null = null

/**
 * The token of a reset or invite link, from location.hash. On first read the hash is removed from
 * the address bar and this history entry at once (replaceState), so it doesn't stay in history;
 * the token then lives only here in memory, for this page.
 */
export function takeHashToken(path: string) {
  const hash = window.location.hash.slice(1)
  if (hash) {
    const params = new URLSearchParams(hash)
    const token = params.get("token") ?? (hash.includes("=") ? null : decodeURIComponent(hash))
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`)
    hashToken = token ? { path, token } : null
  }
  return hashToken?.path === path ? hashToken.token : null
}

export function forgetHashToken() {
  hashToken = null
}

/** Only same-console paths are followed after sign-in, never another site. */
export function safeAdminReturn(from: unknown) {
  return typeof from === "string" && from.startsWith("/admin") && !from.startsWith("//") && !from.startsWith("/admin/sign-in")
    ? from
    : "/admin"
}
