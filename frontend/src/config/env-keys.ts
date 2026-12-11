/**
 * The only VITE_ variables the app may read. Everything prefixed VITE_ is copied into the public
 * bundle, so a secret must never be one: vite.config.ts fails the build on any other VITE_ name.
 * No imports here: vite.config.ts (Node) loads this file too.
 */
export const ALLOWED_ENV_KEYS = ["VITE_API_BASE_URL", "VITE_APP_ENV"] as const

export type AllowedEnvKey = (typeof ALLOWED_ENV_KEYS)[number]

/**
 * Hosting platforms add their own VITE_ variables to every build (Vercel's "system environment
 * variables": branch, commit message, author, deployment id). They aren't ours and the app never
 * reads them, so the build drops them before Vite loads the environment instead of failing.
 */
export const PLATFORM_ENV_PREFIXES = ["VITE_VERCEL_"] as const

export function isPlatformEnvKey(key: string) {
  return PLATFORM_ENV_PREFIXES.some((prefix) => key.startsWith(prefix))
}

/** VITE_ names that aren't allowed, e.g. ["VITE_PAYSTACK_SECRET"]. */
export function disallowedEnvKeys(keys: Iterable<string>) {
  const allowed: readonly string[] = ALLOWED_ENV_KEYS
  return [...keys].filter((key) => key.startsWith("VITE_") && !allowed.includes(key)).sort()
}

export function disallowedEnvMessage(keys: string[]) {
  return (
    `These VITE_ variables aren't allowed: ${keys.join(", ")}. Anything named VITE_ is published ` +
    `in the app bundle, so it must never hold a secret. Allowed: ${ALLOWED_ENV_KEYS.join(", ")}. ` +
    "Add a new one to src/config/env-keys.ts only if it is safe for anyone to read."
  )
}
