export const ADMIN_LOGIN_PATH = "/admin/login"

/** Router state for /admin/login: where to go back to after signing in. */
export type AdminLoginState = { from?: string }

/** Only admin paths are followed after an admin signs in. */
export function adminReturnPath(from: string | undefined) {
  return from && from.startsWith("/admin") && !from.startsWith(ADMIN_LOGIN_PATH) ? from : "/admin"
}
