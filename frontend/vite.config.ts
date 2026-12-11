import { readFileSync } from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'

import { disallowedEnvKeys, disallowedEnvMessage, isPlatformEnvKey } from './src/config/env-keys.ts'

/**
 * Fails dev and build when any VITE_ variable outside src/config/env-keys.ts is set (in .env files
 * or the shell): VITE_ values are published in the bundle, so a secret must never be one.
 */
function envAllowlist(): Plugin {
  return {
    name: 'paysplit-env-allowlist',
    config(_, { mode }) {
      // Vite reads the environment after config hooks run, so removing the platform's own VITE_
      // variables here keeps them out of import.meta.env and out of the bundle.
      for (const key of Object.keys(process.env)) {
        if (isPlatformEnvKey(key)) delete process.env[key]
      }
      const extra = disallowedEnvKeys(Object.keys(loadEnv(mode, process.cwd(), 'VITE_')))
      if (extra.length) throw new Error(disallowedEnvMessage(extra))
    },
  }
}

/**
 * The headers vercel.json sends, so `vite preview` serves the build as production will. Only
 * difference: connect-src also allows the configured API (VITE_API_BASE_URL), so a local preview
 * can reach a local API. vercel.json itself must name the deployed API origin.
 */
function vercelHeaders(mode: string): Record<string, string> {
  const config = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'vercel.json'), 'utf8')) as {
    headers?: { source: string; headers: { key: string; value: string }[] }[]
  }
  const all = config.headers?.find((rule) => rule.source === '/(.*)')?.headers ?? []
  const apiBase = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL
  const apiOrigin = apiBase ? new URL(apiBase).origin : null
  return Object.fromEntries(
    all
      .filter((header) => header.key !== 'Strict-Transport-Security')
      .map((header) => [
        header.key,
        header.key === 'Content-Security-Policy' && apiOrigin
          ? header.value.replace("connect-src 'self'", `connect-src 'self' ${apiOrigin}`)
          : header.value,
      ]),
  )
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => ({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [envAllowlist(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    // Source maps are not published: they would hand out the original source.
    sourcemap: false,
    // Fonts are always files: inlined as data: URIs they'd need font-src data: in the CSP.
    assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf|eot)$/i.test(file) ? false : undefined),
    rolldownOptions:
      command === 'build' && mode === 'production'
        ? {
            // Production drops console.log and console.debug (Vite 8's form of esbuild's `pure`).
            // console.error stays, and must never be given a sensitive value.
            treeshake: { manualPureFunctions: ['console.log', 'console.debug'] },
          }
        : {},
  },
  preview: {
    // The same security headers as production (HSTS left out: preview is plain http).
    headers: vercelHeaders(mode),
  },
}))
