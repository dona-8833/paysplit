import { afterEach, describe, expect, it, vi } from "vitest"

import { apiErrorBody, jsonResponse, mockFetch } from "@/test/render"

import { api, getAccessToken, isSessionChecked, refreshAccessToken, restoreSession, setAccessToken } from "./api-client"

afterEach(() => {
  vi.unstubAllGlobals()
})

const session = (token: string) => ({ access_token: token, token_type: "bearer", expires_in: 900 })
const expired = () => jsonResponse(401, apiErrorBody("UNAUTHORIZED", "Invalid access token"))
const noSession = () => jsonResponse(401, apiErrorBody("INVALID_REFRESH_TOKEN", "Ended"))
const authHeader = (fetchMock: ReturnType<typeof mockFetch>, call: number) =>
  new Headers(fetchMock.mock.calls[call][1]?.headers).get("Authorization")

describe("session refresh", () => {
  it("refreshes once and retries a request whose access token expired", async () => {
    const fetchMock = mockFetch()
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(jsonResponse(200, session("fresh")))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
    setAccessToken("stale")

    await expect(api.get("/me/onboarding")).resolves.toEqual({ ok: true })

    expect(String(fetchMock.mock.calls[1][0])).toMatch(/\/auth\/refresh$/)
    expect(authHeader(fetchMock, 1)).toBeNull()
    expect(fetchMock.mock.calls[1][1]?.credentials).toBe("include")
    expect(authHeader(fetchMock, 2)).toBe("Bearer fresh")
    expect(getAccessToken()).toBe("fresh")
  })

  it("signs out locally when the refresh cookie is no longer valid", async () => {
    mockFetch().mockResolvedValueOnce(expired()).mockResolvedValueOnce(noSession())
    setAccessToken("stale")

    await expect(api.get("/me/onboarding")).rejects.toMatchObject({ status: 401 })
    expect(getAccessToken()).toBeNull()
  })

  it("shares one refresh between concurrent callers, since each refresh rotates the cookie", async () => {
    const fetchMock = mockFetch().mockResolvedValueOnce(jsonResponse(200, session("fresh")))

    const results = await Promise.all([refreshAccessToken(), refreshAccessToken(), refreshAccessToken()])

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(results.map((result) => result?.access_token)).toEqual(["fresh", "fresh", "fresh"])
  })

  it("never retries the auth endpoints themselves", async () => {
    const fetchMock = mockFetch().mockResolvedValueOnce(
      jsonResponse(401, apiErrorBody("INVALID_CREDENTIALS", "The email or password is incorrect.")),
    )
    setAccessToken("stale")

    await expect(api.post("/auth/login", { email: "a@b.co", password: "x" })).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it("restoreSession settles as signed out when offline", async () => {
    mockFetch().mockRejectedValueOnce(new TypeError("Failed to fetch"))
    expect(isSessionChecked()).toBe(false)

    await restoreSession()

    expect(isSessionChecked()).toBe(true)
    expect(getAccessToken()).toBeNull()
  })
})
