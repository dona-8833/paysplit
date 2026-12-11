import { describe, expect, it } from "vitest"

import { parseEnv } from "./env"
import { disallowedEnvKeys } from "./env-keys"

describe("environment allowlist (FR-26)", () => {
  it("reads only the allowlisted variables", () => {
    expect(parseEnv({ VITE_API_BASE_URL: "https://api.example.com", VITE_APP_ENV: "production", MODE: "production" })).toEqual({
      apiBaseUrl: "https://api.example.com",
      appEnv: "production",
    })
    expect(parseEnv({}).apiBaseUrl).toBe("")
  })

  it("refuses any other VITE_ variable, naming it but never its value", () => {
    expect(() => parseEnv({ VITE_PAYSTACK_SECRET: "sk_live_x" })).toThrow(/VITE_PAYSTACK_SECRET/)
    expect(() => parseEnv({ VITE_PAYSTACK_SECRET: "sk_live_x" })).not.toThrow(/sk_live_x/)
    expect(disallowedEnvKeys(["VITE_API_BASE_URL", "VITE_X", "NODE_ENV"])).toEqual(["VITE_X"])
  })

  it("refuses a malformed API URL", () => {
    expect(() => parseEnv({ VITE_API_BASE_URL: "javascript:alert(1)" })).toThrow(/VITE_API_BASE_URL/)
  })
})
