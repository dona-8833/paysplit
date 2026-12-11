import { QueryClient } from "@tanstack/react-query"
import { describe, expect, it } from "vitest"

import { getAccessToken, setAccessToken } from "@/lib/api-client"

import { clearLocalSession } from "./hooks"

describe("clearLocalSession (FR-26)", () => {
  it("drops the token and everything cached for the signed-in person", () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(["me", "profile"], { email: "x" })
    queryClient.setQueryData(["transactions"], [1])
    setAccessToken("jwt")

    clearLocalSession(queryClient)

    expect(getAccessToken()).toBeNull()
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0)
  })
})
