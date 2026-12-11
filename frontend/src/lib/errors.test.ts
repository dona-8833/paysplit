import { describe, expect, it } from "vitest"

import { ApiError, NETWORK_ERROR } from "./api-client"
import { errorMessage, errorReference, FORBIDDEN_MESSAGE, GENERIC_ERROR } from "./errors"

const error = (status: number, code: string, message = "Server words", requestId: string | null = null) =>
  new ApiError({ status, code, message, requestId })

describe("errorMessage and errorReference (FR-26)", () => {
  it("shows admin-only and unexpected 403s as one generic refusal", () => {
    expect(errorMessage(error(403, "ADMIN_ONLY", "Admins only: /admin/users"))).toBe(FORBIDDEN_MESSAGE)
    expect(errorMessage(error(403, "SOMETHING_NEW"))).toBe(FORBIDDEN_MESSAGE)
    expect(errorMessage(error(403, "STEP_UP_REQUIRED", "Confirm your password to continue."))).toBe("Confirm your password to continue.")
  })

  it("hides server details on a 500 but gives the request id as a reference", () => {
    const failure = error(500, "INTERNAL_ERROR", "Traceback…", "req-123")
    expect(errorMessage(failure)).toBe(GENERIC_ERROR)
    expect(errorReference(failure)).toBe("Reference: req-123")
    expect(errorReference(error(422, "VALIDATION_ERROR", "x", "req-1"))).toBeNull()
  })

  it("keeps the network message and the server's message for ordinary 4xx", () => {
    expect(errorMessage(error(0, NETWORK_ERROR, "We couldn't reach PaySplit."))).toBe("We couldn't reach PaySplit.")
    expect(errorMessage(error(409, "FUNDS_ALREADY_ALLOCATED", "Already split."))).toBe("Already split.")
    expect(errorMessage(new Error("boom"))).toBe(GENERIC_ERROR)
  })
})
