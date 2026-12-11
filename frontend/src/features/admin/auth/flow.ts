/**
 * The sign-in flow between pages (sign-in -> verify or enrol). The MFA token lives only here, in
 * memory: never in the URL, router state (which browsers persist), storage or the query cache. A
 * reload loses it, and the person starts again from the sign-in page.
 */
export type MfaFlow = {
  mfaToken: string
  next: "mfa_verify" | "mfa_enrol"
  /** ms since epoch; past it the server refuses the token (MFA_TOKEN_EXPIRED). */
  expiresAt: number
  /** Where to go once signed in. */
  from: string
}

let flow: MfaFlow | null = null
let expired = false

export function startMfaFlow(value: Omit<MfaFlow, "expiresAt"> & { expiresIn: number }) {
  const { expiresIn, ...rest } = value
  flow = { ...rest, expiresAt: Date.now() + expiresIn * 1000 }
  expired = false
}

export function currentMfaFlow() {
  if (flow && flow.expiresAt <= Date.now()) {
    flow = null
    expired = true
  }
  return flow
}

/** Whether the last flow ran out of time (vs. never started, e.g. after a reload). */
export function mfaFlowExpired() {
  return expired
}

export function endMfaFlow({ timedOut = false } = {}) {
  flow = null
  expired = timedOut
  enrolStarts.clear()
}

const enrolStarts = new Map<string, Promise<unknown>>()

/**
 * One POST /mfa/enrol/start per MFA token: a second call (React's development double effects, a
 * remount) would create a different secret than the QR code already on screen.
 */
export function enrolStartOnce<T>(mfaToken: string, start: () => Promise<T>): Promise<T> {
  if (!enrolStarts.has(mfaToken)) {
    const promise = start()
    promise.catch(() => enrolStarts.delete(mfaToken))
    enrolStarts.set(mfaToken, promise)
  }
  return enrolStarts.get(mfaToken) as Promise<T>
}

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
