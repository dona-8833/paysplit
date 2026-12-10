/** Helpers for Didit's hosted verification flow (FR-04). */

/** Where Didit sends people back (set the backend's KYC_RETURN_URL to this path). */
export const KYC_RETURN_PATH = "/onboarding/kyc/return"
/** The backend's old default return path, still accepted. */
export const LEGACY_KYC_RETURN_PATH = "/onboarding/verification"

/** Message our own return page posts to its parent when Didit lands it inside the iframe. */
export const KYC_RETURN_MESSAGE = "paysplit:kyc-return"

export function isReturnPath(pathname: string) {
  const path = pathname.replace(/\/+$/, "")
  return path === KYC_RETURN_PATH || path === LEGACY_KYC_RETURN_PATH
}

function isFramed() {
  try {
    return window.self !== window.top
  } catch {
    // A cross-origin parent: we are framed.
    return true
  }
}

/**
 * True when Didit has loaded our return page inside the verification iframe. The app must not start
 * there: it would restore the session in parallel with the parent tab, and the server treats a
 * reused refresh token as theft.
 */
export function isFramedKycReturn() {
  return typeof window !== "undefined" && isReturnPath(window.location.pathname) && isFramed()
}

/** Only https session links are opened; anything else is treated as a broken reply. */
export function isSafeSessionUrl(url: string) {
  try {
    return new URL(url).protocol === "https:"
  } catch {
    return false
  }
}

/** Full-page navigation, behind an object so tests can replace it. */
export const navigation = {
  assign: (url: string) => window.location.assign(url),
}
