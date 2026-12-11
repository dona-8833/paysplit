import { useState } from "react"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { api, clearAccessToken, setAccessToken } from "@/lib/api-client"
import { jsonResponse, renderRoute, serveApi } from "@/test/render"

import { isStepUpCancelled, useStepUp, withStepUp } from "./step-up"
import { StepUpProvider } from "./StepUpProvider"

const ok = (body: unknown, status = 200) => jsonResponse(status, body)
const fail = (status: number, code: string, headers: Record<string, string> = {}) =>
  jsonResponse(status, { error: { code, message: "Refused", fields: null } }, headers)

/** A button that runs one protected request through step-up and shows how it ended. */
function Protected() {
  const stepUp = useStepUp()
  const [result, setResult] = useState("")
  return (
    <>
      <button
        type="button"
        onClick={() =>
          stepUp
            .run((token) => api.patch<{ ok: boolean }>("/me/profile", { phone: "+2348034567890" }, withStepUp(token)))
            .then(() => setResult("saved"))
            .catch((error: unknown) => setResult(isStepUpCancelled(error) ? "cancelled" : "failed"))
        }
      >
        Save
      </button>
      <p data-testid="result">{result}</p>
    </>
  )
}

const renderProtected = () =>
  renderRoute(
    "/",
    <StepUpProvider>
      <Protected />
    </StepUpProvider>,
  )

const patches = (fetchMock: ReturnType<typeof serveApi>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")
const header = (call: unknown[], name: string) => new Headers((call[1] as RequestInit).headers).get(name)

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

describe("step-up (FR-25)", () => {
  it("asks for the password on 403 STEP_UP_REQUIRED and retries once with the token", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "PATCH /me/profile": [fail(403, "STEP_UP_REQUIRED"), ok({ ok: true })],
      "POST /auth/step-up": ok({ step_up_token: "one-time-token", expires_in: 300 }),
    })
    renderProtected()

    await user.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByRole("dialog", { name: "Confirm it's you" })).toBeInTheDocument()
    expect(screen.getByText("Why am I being asked?")).toBeInTheDocument()
    await user.type(screen.getByLabelText("Password"), "correct horse 1")
    await user.click(screen.getByRole("button", { name: "Continue" }))

    expect(await screen.findByTestId("result")).toHaveTextContent("saved")
    const [first, second] = patches(fetchMock)
    expect(header(first, "X-Step-Up-Token")).toBeNull()
    expect(header(second, "X-Step-Up-Token")).toBe("one-time-token")
    expect(patches(fetchMock)).toHaveLength(2)
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    // Kept only in memory, never in browser storage.
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("one-time-token")
  })

  it("shows a wrong password on the field without refreshing the session or retrying", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "PATCH /me/profile": fail(403, "STEP_UP_REQUIRED"),
      "POST /auth/step-up": fail(401, "INVALID_PASSWORD"),
    })
    renderProtected()

    await user.click(screen.getByRole("button", { name: "Save" }))
    await user.type(await screen.findByLabelText("Password"), "wrong-pass1")
    await user.click(screen.getByRole("button", { name: "Continue" }))

    expect(await screen.findByText("That password isn't right. Try again.")).toBeInTheDocument()
    expect(screen.getByLabelText("Password")).toHaveValue("")
    const calls = fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname)
    expect(calls.filter((path) => path.endsWith("/auth/step-up"))).toHaveLength(1)
    expect(calls.some((path) => path.endsWith("/auth/refresh"))).toBe(false)
  })

  it("shows the wait on 429 and blocks another try until it passes", async () => {
    const user = userEvent.setup()
    serveApi({
      "PATCH /me/profile": fail(403, "STEP_UP_REQUIRED"),
      "POST /auth/step-up": fail(429, "RATE_LIMITED", { "Retry-After": "30" }),
    })
    renderProtected()

    await user.click(screen.getByRole("button", { name: "Save" }))
    await user.type(await screen.findByLabelText("Password"), "some-pass1")
    await user.click(screen.getByRole("button", { name: "Continue" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts. Try again in 30 seconds.")
    expect(screen.getByRole("button", { name: /Try again in \d+s/ })).toBeDisabled()
  })

  it("rejects quietly with StepUpCancelled when the dialog is closed", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({ "PATCH /me/profile": fail(403, "STEP_UP_REQUIRED") })
    renderProtected()

    await user.click(screen.getByRole("button", { name: "Save" }))
    await user.click(await screen.findByRole("button", { name: "Cancel" }))

    expect(await screen.findByTestId("result")).toHaveTextContent("cancelled")
    expect(patches(fetchMock)).toHaveLength(1)
  })
})
