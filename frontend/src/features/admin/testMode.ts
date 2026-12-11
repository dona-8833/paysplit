import { getEnv } from "@/config/env"

/** Test-only actions show when the server says it's in test mode and this build isn't production. */
export function testModeEnabled(serverTestMode: boolean | undefined) {
  return Boolean(serverTestMode) && getEnv().appEnv !== "production"
}
