import { afterEach, describe, expect, it, vi } from "vitest"

import { apiErrorBody, jsonResponse, mockFetch } from "@/test/render"

import { api, ApiError, clearAccessToken, getAccessToken, NETWORK_ERROR, setAccessToken } from "./api-client"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("api client", () => {
  it("prefixes /api/v1, sends JSON with cookies and the in-memory bearer token", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://api.test/")
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }))
    setAccessToken("token-123")

    await expect(api.post("/auth/register", { email: "a@b.co" })).resolves.toEqual({ ok: true })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("http://api.test/api/v1/auth/register")
    expect(init?.credentials).toBe("include")
    expect(init?.method).toBe("POST")
    const headers = new Headers(init?.headers)
    expect(headers.get("Authorization")).toBe("Bearer token-123")
    expect(headers.get("Content-Type")).toBe("application/json")
    expect(init?.body).toBe('{"email":"a@b.co"}')
  })

  it("keeps the token out of web storage", () => {
    setAccessToken("secret")
    expect(getAccessToken()).toBe("secret")
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("secret")
    clearAccessToken()
    expect(getAccessToken()).toBeNull()
  })

  it("parses the error body and Retry-After into an ApiError", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(429, apiErrorBody("RATE_LIMITED", "Too many requests."), { "Retry-After": "42" }),
    )

    const error = await api.post("/auth/register", {}).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 429, code: "RATE_LIMITED", message: "Too many requests.", retryAfter: 42 })
  })

  it("keeps per-field messages from a 422", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(422, apiErrorBody("VALIDATION_ERROR", "Request validation failed.", { email: "Bad email" })),
    )

    await expect(api.post("/auth/register", {})).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      fields: { email: "Bad email" },
    })
  })

  it("turns a failed request into a NETWORK_ERROR", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"))

    await expect(api.get("/auth/me")).rejects.toMatchObject({ status: 0, code: NETWORK_ERROR })
  })
})
