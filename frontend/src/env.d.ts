/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the PaySplit API, e.g. http://localhost:8000 (the client adds /api/v1). */
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
