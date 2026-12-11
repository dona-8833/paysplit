import { renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { ApiError, NETWORK_ERROR } from "./api-client"
import { isUnconfirmed, useIdempotencyKey, useSingleFlight } from "./idempotency"

const network = new ApiError({ status: 0, code: NETWORK_ERROR, message: "offline" })
const serverError = new ApiError({ status: 503, code: "PROVIDER_UNAVAILABLE", message: "later" })
const refused = new ApiError({ status: 409, code: "FUNDS_ALREADY_ALLOCATED", message: "no" })

describe("useIdempotencyKey", () => {
  it("keeps the key for a retry when the outcome is unknown, and ends the intent otherwise", () => {
    const { result } = renderHook(() => useIdempotencyKey(["amount", 500]))
    const first = result.current.current()
    expect(result.current.current()).toBe(first)

    result.current.settle(network)
    expect(result.current.current()).toBe(first)
    result.current.settle(serverError)
    expect(result.current.current()).toBe(first)

    result.current.settle(refused)
    const second = result.current.current()
    expect(second).not.toBe(first)

    result.current.settle()
    expect(result.current.current()).not.toBe(second)
  })

  it("uses a new key when the inputs change, and start() begins a fresh intent", () => {
    const { result, rerender } = renderHook(({ amount }) => useIdempotencyKey([amount]), { initialProps: { amount: 500 } })
    const first = result.current.current()
    rerender({ amount: 600 })
    const changed = result.current.current()
    expect(changed).not.toBe(first)
    result.current.start()
    expect(result.current.current()).not.toBe(changed)
  })

  it("treats network errors and 5xx as unconfirmed, 4xx as refused", () => {
    expect(isUnconfirmed(network)).toBe(true)
    expect(isUnconfirmed(serverError)).toBe(true)
    expect(isUnconfirmed(refused)).toBe(false)
    expect(isUnconfirmed(new Error("x"))).toBe(false)
  })
})

describe("useSingleFlight", () => {
  it("ignores a second call while the first is in flight", async () => {
    const { result } = renderHook(() => useSingleFlight())
    let calls = 0
    let finish: () => void = () => {}
    const slow = () => {
      calls += 1
      return new Promise<void>((resolve) => (finish = resolve))
    }
    const first = result.current(slow)
    void result.current(slow)
    expect(calls).toBe(1)
    finish()
    await first
    void result.current(slow)
    expect(calls).toBe(2)
    finish()
  })
})
