import "@testing-library/jest-dom/vitest"
import { cleanup, configure } from "@testing-library/react"
import { afterEach } from "vitest"

import { resetSession } from "@/lib/api-client"

// findBy*/waitFor default to 1s, which a cold, parallel run can exceed on slower machines.
configure({ asyncUtilTimeout: 3000 })

// Vitest globals are off, so Testing Library can't register its own cleanup.
afterEach(() => {
  cleanup()
  // The session (token, "checked" flag, any in-flight refresh) is module state: start each test fresh.
  resetSession()
})
