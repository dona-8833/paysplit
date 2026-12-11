import { z } from "zod"

import { ALLOWED_ENV_KEYS, disallowedEnvKeys, disallowedEnvMessage } from "./env-keys"

/** Empty means same origin; otherwise an http(s) origin such as https://api.example.com. */
const origin = z
  .string()
  .trim()
  .refine((value) => value === "" || /^https?:\/\/[^\s/]+(\/.*)?$/.test(value), "must be empty or an http(s) URL")

const schema = z.object({
  VITE_API_BASE_URL: origin.optional().default(""),
  VITE_APP_ENV: z.enum(["development", "preview", "production", "test"]).optional(),
})

export type AppEnv = { apiBaseUrl: string; appEnv: "development" | "preview" | "production" | "test" }

/**
 * Reads the allowlisted VITE_ variables (src/config/env-keys.ts) and nothing else. The build
 * already refuses other VITE_ names; this repeats the check so a misconfigured bundle fails loudly.
 */
export function parseEnv(source: Record<string, unknown>): AppEnv {
  const extra = disallowedEnvKeys(Object.keys(source))
  if (extra.length) throw new Error(disallowedEnvMessage(extra))
  const picked = Object.fromEntries(ALLOWED_ENV_KEYS.map((key) => [key, source[key]]).filter(([, value]) => value !== undefined))
  const result = schema.safeParse(picked)
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")
    throw new Error(`Invalid environment: ${problems}`)
  }
  return {
    apiBaseUrl: result.data.VITE_API_BASE_URL,
    appEnv: result.data.VITE_APP_ENV ?? (source.PROD === true ? "production" : "development"),
  }
}

/** The app's environment, read now. Cheap, so callers read it when needed (tests can stub it). */
export function getEnv() {
  // Each key is read by name: passing import.meta.env whole would make Vite copy every VITE_
  // variable present at build time into the bundle.
  return parseEnv({
    VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
    VITE_APP_ENV: import.meta.env.VITE_APP_ENV,
    PROD: import.meta.env.PROD,
  })
}

/** Checked once at startup, so a bad configuration fails before anything renders. */
export const env = getEnv()
