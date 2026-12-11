import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderToStaticMarkup } from "react-dom/server"
import { createMemoryRouter, RouterProvider } from "react-router"

import { api, clearAccessToken, getAccessToken, resetSession, setAccessToken } from "@/lib/api-client"
import { clearAdminCache, clearCustomerCache, createQueryClient } from "@/lib/query-client"
import { triggerLabel, typeLabel } from "@/features/transactions/labels"
import { apiErrorBody, jsonResponse, mockFetch, renderRoutes, withQueryClient } from "@/test/render"

import { adminApi, adminClient } from "./lib/admin-api-client"
import { resetAdminSessionState, signOutAdmin, startAdminSession } from "./lib/admin-session"
import { adminKeys } from "./lib/keys"
import { runStatusTone } from "./payins/schemas"
import { currentMfaFlow, endMfaFlow, startMfaFlow, takeHashToken } from "./auth/flow"
import { SignInPage } from "./auth/pages/SignInPage"
import { VerifyPage } from "./auth/pages/VerifyPage"
import { PayinAction } from "./components/PayinAction"
import { rangeProblem } from "./salary-payments/schemas"
import { instructionAccountNumber, toRunDetail } from "./payins/api"
import type { PayinRunDetail } from "./payins/schemas"

beforeEach(() => {
  resetSession()
  adminClient.resetSession()
  resetAdminSessionState()
  endMfaFlow()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const authHeader = (fetchMock: ReturnType<typeof mockFetch>, call: number) =>
  new Headers(fetchMock.mock.calls[call][1]?.headers).get("Authorization")

describe("admin API client (FR-29)", () => {
  it("keeps the admin and customer tokens apart", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockImplementation(async () => jsonResponse(200, {}))
    setAccessToken("customer-token")
    adminClient.setAccessToken("admin-token")

    await api.get("/me")
    await adminApi.get("/admin/me")

    expect(authHeader(fetchMock, 0)).toBe("Bearer customer-token")
    expect(authHeader(fetchMock, 1)).toBe("Bearer admin-token")
    clearAccessToken()
    expect(adminClient.getAccessToken()).toBe("admin-token")
  })

  it("refreshes with POST /admin/auth/refresh on a 401, never the customer refresh", async () => {
    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, apiErrorBody("TOKEN_EXPIRED", "Expired")))
      .mockResolvedValueOnce(jsonResponse(200, { access_token: "fresh", expires_in: 600 }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
    adminClient.setAccessToken("old")

    await adminApi.get("/admin/overview")

    expect(String(fetchMock.mock.calls[1][0])).toMatch(/\/api\/v1\/admin\/auth\/refresh$/)
    expect(authHeader(fetchMock, 2)).toBe("Bearer fresh")
    expect(getAccessToken()).toBeNull()
  })

  it("doesn't refresh after a wrong code", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse(401, apiErrorBody("INVALID_CODE", "Wrong code")))
    adminClient.setAccessToken("token")
    await expect(adminApi.put("/admin/me/password", {})).rejects.toMatchObject({ code: "INVALID_CODE" })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("cache namespaces", () => {
  it("customer sign-out keeps admin queries, admin sign-out keeps customer ones", () => {
    const client = createQueryClient()
    client.setQueryData(["dashboard"], 1)
    client.setQueryData(adminKeys.overview, 2)

    clearCustomerCache(client)
    expect(client.getQueryData(["dashboard"])).toBeUndefined()
    expect(client.getQueryData(adminKeys.overview)).toBe(2)

    client.setQueryData(["dashboard"], 1)
    clearAdminCache(client)
    expect(client.getQueryData(adminKeys.overview)).toBeUndefined()
    expect(client.getQueryData(["dashboard"])).toBe(1)
  })

  it("admin sign-out forgets the admin token and tells other tabs, without a token in the message", async () => {
    const posted: unknown[] = []
    class FakeChannel {
      onmessage: ((event: MessageEvent) => void) | null = null
      postMessage(message: unknown) {
        posted.push(message)
      }
    }
    vi.stubGlobal("BroadcastChannel", FakeChannel)
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    const client = createQueryClient()
    startAdminSession(client, { access_token: "admin-token", expires_in: 600 })
    setAccessToken("customer-token")

    await signOutAdmin(client, "signed_out")

    expect(adminClient.getAccessToken()).toBeNull()
    expect(getAccessToken()).toBe("customer-token")
    expect(posted).toContainEqual({ type: "signed-out", reason: "signed_out" })
    expect(JSON.stringify(posted)).not.toContain("admin-token")
  })
})

describe("sign-in (FR-29)", () => {
  const routes = [
    { path: "/admin/sign-in", element: <SignInPage /> },
    { path: "/admin/sign-in/verify", element: <VerifyPage /> },
  ]

  it("shows the server's wrong-credentials answer in the console's words", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse(401, apiErrorBody("INVALID_CREDENTIALS", "Nope")))
    renderRoutes(routes, "/admin/sign-in")
    await userEvent.type(screen.getByLabelText("Email"), "ops@paysplit.test")
    await userEvent.type(screen.getByLabelText("Password"), "secret-password-1")
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }))
    expect(await screen.findByText("Email or password is incorrect.")).toBeInTheDocument()
    expect(document.title).toBe("PaySplit Admin · Sign in")
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex")
  })

  it("explains a lockout in minutes", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(423, { error: { code: "ADMIN_LOCKED", message: "Locked", fields: null, details: { retry_after_seconds: 600 } } }),
    )
    renderRoutes(routes, "/admin/sign-in")
    await userEvent.type(screen.getByLabelText("Email"), "ops@paysplit.test")
    await userEvent.type(screen.getByLabelText("Password"), "x")
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }))
    expect(await screen.findByText("Too many attempts. Try again in 10 minutes.")).toBeInTheDocument()
  })

  it("moves to the code step with the MFA token in memory only, not the URL", async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { next: "mfa_verify", mfa_token: "mfa-secret", expires_in: 300 }))
    const { router } = renderRoutes(routes, "/admin/sign-in")
    await userEvent.type(screen.getByLabelText("Email"), "ops@paysplit.test")
    await userEvent.type(screen.getByLabelText("Password"), "secret-password-1")
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }))
    expect(await screen.findByRole("heading", { name: "Enter your code" })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/sign-in/verify")
    expect(JSON.stringify(router.state.location)).not.toContain("mfa-secret")
    expect(currentMfaFlow()?.mfaToken).toBe("mfa-secret")
    expect(window.sessionStorage.length + window.localStorage.length).toBe(0)
  })

  it("sends an expired code step back to sign-in with the reason", async () => {
    startMfaFlow({ mfaToken: "t", next: "mfa_verify", expiresIn: -1, from: "/admin" })
    const { router } = renderRoutes(routes, "/admin/sign-in/verify")
    await waitFor(() => expect(router.state.location.search).toBe("?reason=mfa_expired"))
    expect(screen.getByText("That took too long. Please sign in again.")).toBeInTheDocument()
  })
})

describe("reset and invite links", () => {
  it("takes the token from the hash and removes it from the address at once", () => {
    window.history.replaceState(null, "", "/admin/reset-password#token=abc123")
    expect(takeHashToken("/admin/reset-password")).toBe("abc123")
    expect(window.location.hash).toBe("")
    expect(window.location.href).not.toContain("abc123")
    // Still available to the page (React may read it twice), only for that page.
    expect(takeHashToken("/admin/reset-password")).toBe("abc123")
    expect(takeHashToken("/admin/accept-invite")).toBeNull()
  })
})

describe("pay-ins (FR-32)", () => {
  it("styles only completed runs as success and in-progress runs with a spinner", () => {
    expect(runStatusTone("completed")).toEqual({ tone: "success", spinning: false })
    expect(runStatusTone("partially_completed").tone).toBe("attention")
    expect(runStatusTone("split_failed").tone).toBe("danger")
    expect(runStatusTone("transfers_pending")).toEqual({ tone: "info", spinning: true })
    expect(runStatusTone("cancelled")).toEqual({ tone: "neutral", spinning: false })
  })

  it("keeps the instruction account number out of the cached run", () => {
    const run = toRunDetail({
      id: "run-1",
      instructions: { account_number: "0123456789", bank_name: "Test Bank", account_name: "A", amount_minor: 100, narration: "PS-1", app_url: "https://x" },
      split: null,
      timeline: [],
      actions: { can_cancel: true, can_check_provider: true, check_available_at: null, can_split_now: false },
    } as unknown as PayinRunDetail)
    expect(JSON.stringify(run)).not.toContain("0123456789")
    expect(instructionAccountNumber("run-1")).toBe("0123456789")
  })

  it("shows why a user can't receive a pay-in as text", () => {
    const router = createMemoryRouter(
      [{ path: "/", element: <PayinAction userId="u1" name="Ada" payin={{ eligible: false, reason_code: "KYC", reason: "ID verification isn't approved." }} /> }],
    )
    const html = renderToStaticMarkup(withQueryClient(<RouterProvider router={router} />))
    expect(html).toContain("Not eligible: ID verification isn&#x27;t approved.")
    expect(html).toContain("disabled")
  })

  it("limits salary-payment date ranges to 366 days", () => {
    expect(rangeProblem("2026-01-01", "2026-12-31")).toBeNull()
    expect(rangeProblem("2025-01-01", "2026-12-31")).toBe("Choose a range of 366 days or less.")
    expect(rangeProblem("2026-02-01", "2026-01-01")).toBe("The start date must be on or before the end date.")
  })
})

describe("customer-side labels (FR-32)", () => {
  it("names admin test pay-ins and admin-started splits", () => {
    expect(typeLabel("salary_credit", "Test salary pay-in")).toBe("Test salary pay-in")
    expect(typeLabel("salary_credit", "Salary")).toBe("Salary received")
    expect(triggerLabel("admin")).toBe("Started by PaySplit (test)")
    expect(triggerLabel("manual")).toBe("Run Now")
  })
})
