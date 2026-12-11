/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the PaySplit API, e.g. http://localhost:8000 (the client adds /api/v1). */
  readonly VITE_API_BASE_URL?: string
  /** development, preview, production or test. Read through src/config/env.ts only. */
  readonly VITE_APP_ENV?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
