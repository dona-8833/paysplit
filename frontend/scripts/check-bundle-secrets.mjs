#!/usr/bin/env node
/**
 * Fails the build if dist/ contains anything that looks like a secret or a token (FR-26), or a
 * source map. Prints the file and the pattern's name, never the matching text.
 *
 * Usage: node scripts/check-bundle-secrets.mjs [dist-dir]   (runs as npm "postbuild")
 */
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

const dist = path.resolve(process.argv[2] ?? "dist")

/** [name shown in the report, pattern]. Names describe the pattern, never the value. */
const PATTERNS = [
  ["Paystack test secret key (sk_test_)", /sk_test_/],
  ["Paystack live secret key (sk_live_)", /sk_live_/],
  ["webhook signing secret (whsec_)", /whsec_/],
  ["PEM block (-----BEGIN)", /-----BEGIN/],
  ["PAYSTACK_SECRET", /PAYSTACK_SECRET/],
  ["DIDIT_API_KEY", /DIDIT_API_KEY/],
  ["RESEND_API_KEY", /RESEND_API_KEY/],
  ["JWT_SECRET", /JWT_SECRET/],
  ["JWT-shaped string (eyJ….….…)", /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/],
]

const TEXT_FILES = /\.(js|mjs|cjs|css|html|json|txt|svg|webmanifest|xml|map)$/i

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

let files
try {
  files = walk(dist)
} catch {
  console.error(`check-bundle-secrets: ${dist} not found. Run the build first.`)
  process.exit(1)
}

const findings = []
for (const file of files) {
  const relative = path.relative(process.cwd(), file)
  if (file.endsWith(".map")) findings.push([relative, "source map (must not be published)"])
  if (!TEXT_FILES.test(file)) continue
  const text = readFileSync(file, "utf8")
  for (const [name, pattern] of PATTERNS) {
    if (pattern.test(text)) findings.push([relative, name])
  }
}

if (findings.length) {
  console.error("check-bundle-secrets: the build contains things that must not be published:")
  for (const [file, name] of findings) console.error(`  ${file}: ${name}`)
  console.error("Remove the value from the source or environment; never print it to check.")
  process.exit(1)
}
console.log(`check-bundle-secrets: ${files.length} files in ${path.relative(process.cwd(), dist) || "."} checked, nothing found.`)
