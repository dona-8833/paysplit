/**
 * Remembers which verification this tab started, so the return route can ask the server to sync it
 * after Didit sends the user back. Kept in sessionStorage (this tab only, gone when it closes): it is
 * an opaque id, never a result. The result always comes from the server.
 */
const KEY = "ps_kyc_verification"

export function rememberVerification(verificationId: string) {
  try {
    sessionStorage.setItem(KEY, verificationId)
  } catch {
    // Storage unavailable (private mode): the return route falls back to polling the status.
  }
}

export function currentVerification(): string | null {
  try {
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function forgetVerification() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}
