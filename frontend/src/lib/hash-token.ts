let hashToken: { path: string; token: string } | null = null

/**
 * The token of an emailed link (reset password, invite), from location.hash. On first read the hash
 * is removed from the address bar and this history entry at once (replaceState), so it doesn't stay
 * in history; the token then lives only here in memory, for this page. Never stored anywhere else.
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
