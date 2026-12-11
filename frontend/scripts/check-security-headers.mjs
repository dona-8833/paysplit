#!/usr/bin/env node
/**
 * Checks vercel.json's Content-Security-Policy against the API the build talks to: the API origin
 * (VITE_API_BASE_URL) must be in connect-src, or every request would be blocked in production.
 * A production build (VITE_APP_ENV=production) also refuses the placeholder origin.
 *
 * Usage: node scripts/check-security-headers.mjs   (runs as part of npm "postbuild")
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { loadEnv } from "vite"

const PLACEHOLDER = "https://api.paysplit.invalid"
const root = process.cwd()
const env = { ...loadEnv(process.env.MODE ?? "production", root, "VITE_") }
const config = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8"))
const headers = config.headers?.find((rule) => rule.source === "/(.*)")?.headers ?? []
const csp = headers.find((header) => header.key === "Content-Security-Policy")?.value

const problems = []
if (!csp) problems.push("vercel.json has no Content-Security-Policy header.")
const connect = (csp ?? "").split(";").map((part) => part.trim()).find((part) => part.startsWith("connect-src")) ?? ""
const sources = connect.split(/\s+/).slice(1)

const base = env.VITE_API_BASE_URL?.trim()
if (base) {
  let origin = null
  try {
    origin = new URL(base).origin
  } catch {
    problems.push("VITE_API_BASE_URL is not a URL.")
  }
  const local = origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  if (origin && !local && !sources.includes(origin)) {
    problems.push(`connect-src doesn't include the API origin ${origin}: add it to vercel.json.`)
  }
}
if (env.VITE_APP_ENV === "production" && sources.includes(PLACEHOLDER)) {
  problems.push(`connect-src still has the placeholder ${PLACEHOLDER}: replace it with the real API origin.`)
}

if (problems.length) {
  console.error("check-security-headers:")
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}
console.log("check-security-headers: vercel.json CSP allows the configured API.")
