import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import {
  COUNTRIES,
  DOCUMENT_CONFIG,
  INTERNATIONAL_CONFIG,
  NIGERIA_CONFIG,
  makeKycStatus,
  makeProfile,
} from "@/test/fixtures/kyc"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { apiErrorBody, jsonResponse, mockFetch, renderRoutes } from "@/test/render"

import { navigation } from "../didit"
import { forgetIdNumber } from "../id-number-store"
import { forgetVerification, rememberVerification } from "../verification-store"
import { IdentityStep } from "./IdentityStep"
import { KycReturnPage } from "./KycReturnPage"
import { LivenessStep } from "./LivenessStep"
import { ProfileBasicsStep } from "./ProfileBasicsStep"

type Reply = Response | (() => Response)
type Routes = Record<string, Reply | Reply[]>

/** Answers by "METHOD /path-suffix"; an array replies in turn (the last one repeats). */
function serve(routes: Routes) {
  const fetchMock = mockFetch()
  const counters: Record<string, number> = {}
  fetchMock.mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname
    const method = init?.method ?? "GET"
    const key = Object.keys(routes).find((route) => {
      const [m, suffix] = route.split(" ")
      return m === method && path.endsWith(suffix)
    })
    if (!key) return jsonResponse(404, apiErrorBody("NOT_FOUND", "Not found"))
    const entry = routes[key]
    const list = Array.isArray(entry) ? entry : [entry]
    const index = Math.min(counters[key] ?? 0, list.length - 1)
    counters[key] = (counters[key] ?? 0) + 1
    const reply = list[index]
    return typeof reply === "function" ? reply() : reply.clone()
  })
  return fetchMock
}

const ok = (body: unknown, status = 200) => jsonResponse(status, body)

function calls(fetchMock: ReturnType<typeof mockFetch>, method: string, suffix: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? "GET") === method && new URL(String(input)).pathname.endsWith(suffix),
  )
}

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  forgetVerification()
  forgetIdNumber()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const baseRoutes: Routes = {
  "GET /me/onboarding": ok(makeOnboarding()),
  "GET /meta/countries": ok(COUNTRIES),
  "GET /kyc/config": ok(NIGERIA_CONFIG),
  "GET /kyc/status": ok(makeKycStatus()),
}

function renderAt(path: string, element: React.ReactElement, routePath = path.split("?")[0]) {
  return renderRoutes([{ path: routePath, element }], path)
}

describe("profile basics (FR-03)", () => {
  it("prefills from the server, validates the number for the country and saves E.164", async () => {
    const fetchMock = serve({
      ...baseRoutes,
      "GET /me/profile": ok(makeProfile({ country_code: "NG", phone_e164: "+2348034567890" })),
      "PUT /me/profile": ok(makeProfile({ country_code: "NG", phone_e164: "+2348031112222", profile_complete: true })),
    })
    const { router } = renderAt("/kyc/profile", <ProfileBasicsStep />)
    const phone = await screen.findByLabelText("Mobile Phone Number")
    await waitFor(() => expect(phone).toHaveValue("0803 456 7890"))
    expect(screen.getByText("+234")).toBeInTheDocument()

    const user = userEvent.setup()
    await user.clear(phone)
    await user.type(phone, "12")
    await user.click(screen.getByRole("button", { name: "Continue" }))
    expect(await screen.findByText("Enter a valid mobile number for the selected country")).toBeInTheDocument()
    expect(phone).toHaveAttribute("aria-invalid", "true")

    await user.clear(phone)
    await user.type(phone, "0803 111 2222")
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/kyc/identity"))
    const [, init] = calls(fetchMock, "PUT", "/me/profile")[0]
    expect(JSON.parse(String(init?.body))).toEqual({ country_code: "NG", phone: "+2348031112222" })
  })

  it("lists every country, and the dial code picker switches the country", async () => {
    const fetchMock = serve({
      ...baseRoutes,
      "GET /me/profile": ok(makeProfile({ country_code: "NG" })),
      "PUT /me/profile": ok(makeProfile({ country_code: "GH", phone_e164: "+233241234567", profile_complete: true })),
    })
    renderAt("/kyc/profile", <ProfileBasicsStep />)
    const country = await screen.findByLabelText("Country")
    await waitFor(() => expect(country).toHaveValue("NG"))
    expect(screen.getByRole("option", { name: "Ghana" })).toBeInTheDocument()

    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText("Country dial code"), "GH")
    expect(country).toHaveValue("GH")
    expect(screen.getByText("+233")).toBeInTheDocument()

    await user.selectOptions(country, "GB")
    expect(screen.getByLabelText("Country dial code")).toHaveValue("GB")
    expect(screen.getByText("+44")).toBeInTheDocument()

    await user.selectOptions(country, "GH")
    await user.type(screen.getByLabelText("Mobile Phone Number"), "024 123 4567")
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await waitFor(() => expect(calls(fetchMock, "PUT", "/me/profile")).toHaveLength(1))
    const [, init] = calls(fetchMock, "PUT", "/me/profile")[0]
    expect(JSON.parse(String(init?.body))).toEqual({ country_code: "GH", phone: "+233241234567" })
  })

  it("shows server field errors on the inputs", async () => {
    serve({
      ...baseRoutes,
      "GET /me/profile": ok(makeProfile({ country_code: "NG" })),
      "PUT /me/profile": jsonResponse(
        422,
        apiErrorBody("VALIDATION_ERROR", "Invalid phone number.", { phone: "Enter a valid phone number for the selected country." }),
      ),
    })
    renderAt("/kyc/profile", <ProfileBasicsStep />)
    const user = userEvent.setup()
    const phone = await screen.findByLabelText("Mobile Phone Number")
    await user.type(phone, "08034567890")
    await user.click(screen.getByRole("button", { name: "Continue" }))
    expect(await screen.findByText("Enter a valid phone number for the selected country.")).toBeInTheDocument()
  })

  it("locks the country once verification has started", async () => {
    serve({
      ...baseRoutes,
      "GET /me/profile": ok(makeProfile({ country_code: "NG", phone_e164: "+2348034567890" })),
      "GET /kyc/status": ok(makeKycStatus({ overall_status: "in_progress" })),
    })
    renderAt("/kyc/profile", <ProfileBasicsStep />)
    expect(await screen.findByText(/can't be changed after identity verification has started/)).toBeInTheDocument()
    expect(screen.getByLabelText("Country")).toBeDisabled()
  })
})

describe("select verification region (FR-04)", () => {
  it("offers Nigeria Identity and International ID, with each region's methods", async () => {
    serve(baseRoutes)
    const { router } = renderAt("/kyc/identity", <IdentityStep />)
    expect(await screen.findByRole("heading", { name: "Select Verification Region" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: /Nigeria Identity/ })).toBeChecked()
    expect(screen.getByText("BVN + NIN")).toBeInTheDocument()
    expect(screen.getByText("Passport / Driver's License")).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "Bank Verification Number (BVN)" })).toHaveAttribute("aria-checked", "true")

    const bvn = screen.getByRole("textbox", { name: "BVN" })
    expect(bvn).toHaveAttribute("placeholder", "e.g., 22234918239")
    expect(bvn).toHaveAccessibleDescription(/Dial \*565\*0# on your registered mobile number to check BVN/)

    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: "Verify BVN" }))
    expect(await screen.findByText("Enter your 11-digit BVN")).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/kyc/identity")

    await user.click(screen.getByRole("radio", { name: "National ID (NIN)" }))
    expect(screen.getByRole("textbox", { name: "NIN" })).toHaveAccessibleDescription(/Dial \*346#/)
    expect(screen.getByRole("button", { name: "Verify NIN" })).toBeInTheDocument()

    await user.click(screen.getByRole("radio", { name: /International ID/ }))
    expect(screen.getByRole("radio", { name: "Passport" })).toHaveAttribute("aria-checked", "true")
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    expect(screen.getByText("PNG, JPG (up to 2MB)")).toBeInTheDocument()
    await user.click(screen.getByRole("radio", { name: "Driver's License" }))
    await user.click(screen.getByRole("button", { name: "Submit for verification" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/kyc/liveness"))
    expect(router.state.location.search).toBe("?method=drivers_license")
  })

  it("sends a typed BVN to Didit with the session, from memory only", async () => {
    stubCamera(() => Promise.resolve(fakeStream()))
    stubScreen(false)
    const fetchMock = serve({
      ...baseRoutes,
      "POST /kyc/sessions": ok({ verification_id: "v-1", session_url: "https://verify.didit.me/s/1" }, 201),
    })
    renderRoutes(
      [
        { path: "/kyc/identity", element: <IdentityStep /> },
        { path: "/kyc/liveness", element: <LivenessStep /> },
      ],
      "/kyc/identity",
    )
    const user = userEvent.setup()
    await user.type(await screen.findByRole("textbox", { name: "BVN" }), "222 3491 8239")
    await user.click(screen.getByRole("button", { name: "Verify BVN" }))

    expect(await screen.findByTitle("Identity verification with Didit")).toBeInTheDocument()
    const [post] = calls(fetchMock, "POST", "/kyc/sessions")
    expect(JSON.parse(String(post[1]?.body))).toEqual({ method: "bvn", id_number: "22234918239" })
    expect(window.location.href).not.toContain("22234918239")
    expect(JSON.stringify(window.history.state ?? null)).not.toContain("22234918239")
  })

  it("offers only International ID outside Nigeria", async () => {
    serve({ ...baseRoutes, "GET /kyc/config": ok(INTERNATIONAL_CONFIG) })
    renderAt("/kyc/identity", <IdentityStep />)
    expect(await screen.findByRole("radio", { name: /International ID/ })).toBeChecked()
    expect(screen.queryByText("Nigeria Identity")).not.toBeInTheDocument()
  })

  it("shows an older server's single document method under International ID", async () => {
    serve({ ...baseRoutes, "GET /kyc/config": ok(DOCUMENT_CONFIG) })
    const { router } = renderAt("/kyc/identity", <IdentityStep />)
    expect(await screen.findByRole("radio", { name: /International ID/ })).toBeChecked()
    await userEvent.setup().click(screen.getByRole("button", { name: "Submit for verification" }))
    await waitFor(() => expect(router.state.location.search).toBe("?method=document"))
  })

  it("preselects an open verification and continues it without asking for the number again", async () => {
    serve({
      ...baseRoutes,
      "GET /kyc/status": ok(
        makeKycStatus({
          overall_status: "in_progress",
          method: "nin",
          next_action: { code: "CONTINUE_VERIFICATION", message: null, step: "identity" },
        }),
      ),
    })
    const { router } = renderAt("/kyc/identity", <IdentityStep />)
    expect(await screen.findByRole("radio", { name: "National ID (NIN)" })).toHaveAttribute("aria-checked", "true")
    await userEvent.setup().click(screen.getByRole("button", { name: "Continue verification" }))
    await waitFor(() => expect(router.state.location.search).toBe("?method=nin"))
  })
})

function stubCamera(getUserMedia: () => Promise<MediaStream>) {
  vi.stubGlobal("navigator", {
    ...navigator,
    permissions: undefined,
    mediaDevices: { getUserMedia: vi.fn(getUserMedia) },
  })
}

function stubScreen(small: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: small,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

const fakeStream = () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream

describe("Didit window (FR-04)", () => {
  it("explains camera problems instead of opening Didit, and tries again", async () => {
    let attempts = 0
    stubCamera(() => (++attempts === 1 ? Promise.reject(new DOMException("no", "NotFoundError")) : Promise.resolve(fakeStream())))
    stubScreen(false)
    const fetchMock = serve({
      ...baseRoutes,
      "POST /kyc/sessions": ok({ verification_id: "v-1", session_url: "https://verify.didit.me/s/1" }, 201),
    })
    renderAt("/kyc/liveness?method=bvn", <LivenessStep />)
    expect(await screen.findByText("We couldn't find a camera")).toBeInTheDocument()
    expect(calls(fetchMock, "POST", "/kyc/sessions")).toHaveLength(0)

    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByTitle("Identity verification with Didit")).toBeInTheDocument()
  })

  it("opens the session straight away with one idempotency key, reused on a network retry", async () => {
    stubCamera(() => Promise.resolve(fakeStream()))
    stubScreen(false)
    const session = { verification_id: "v-1", session_url: "https://verify.didit.me/session/abc" }
    const fetchMock = serve({
      ...baseRoutes,
      "POST /kyc/sessions": [
        () => {
          throw new TypeError("network down")
        },
        ok(session, 201),
      ],
    })
    renderAt("/kyc/liveness?method=bvn", <LivenessStep />)

    const frame = await screen.findByTitle("Identity verification with Didit")
    expect(frame).toHaveAttribute("src", session.session_url)
    expect(frame.getAttribute("allow")).toContain("camera")
    expect(screen.getByRole("link", { name: /Open in a new tab/ })).toHaveAttribute("target", "_blank")
    expect(screen.queryByRole("button", { name: "Start verification" })).not.toBeInTheDocument()

    const posts = calls(fetchMock, "POST", "/kyc/sessions")
    expect(posts).toHaveLength(2)
    const keys = posts.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"))
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    expect(JSON.parse(String(posts[0][1]?.body))).toEqual({ method: "bvn" })
  })

  it("shows the server's refusal with a way back", async () => {
    stubCamera(() => Promise.resolve(fakeStream()))
    stubScreen(false)
    serve({
      ...baseRoutes,
      "POST /kyc/sessions": jsonResponse(409, apiErrorBody("VERIFICATION_IN_PROGRESS", "Another verification is already in progress.")),
    })
    renderAt("/kyc/liveness?method=passport", <LivenessStep />)
    expect(await screen.findByText("Another verification is already in progress.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Change ID type" })).toHaveAttribute("href", "/kyc/identity")
  })

  it("redirects to Didit on small screens", async () => {
    stubCamera(() => Promise.resolve(fakeStream()))
    stubScreen(true)
    const assign = vi.spyOn(navigation, "assign").mockImplementation(() => undefined)
    serve({
      ...baseRoutes,
      "POST /kyc/sessions": ok({ verification_id: "v-1", session_url: "https://verify.didit.me/s/1" }, 201),
    })
    renderAt("/kyc/liveness?method=nin", <LivenessStep />)
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://verify.didit.me/s/1"))
    expect(screen.queryByTitle("Identity verification with Didit")).not.toBeInTheDocument()
  })
})

describe("demo account liveness", () => {
  const demoMe = ok({ id: "u1", first_name: "Test", last_name: "User", email: "demo@example.com", created_at: "2026-01-01T00:00:00Z", is_demo: true })

  afterEach(() => vi.useRealTimers())

  it("takes a selfie after the liveness prompts, then releases the camera and starts the approved session", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const stop = vi.fn()
    stubCamera(() => Promise.resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream))
    stubScreen(false)
    const fetchMock = serve({
      ...baseRoutes,
      "GET /auth/me": demoMe,
      "POST /kyc/sessions": ok({ verification_id: "v-1", session_url: "" }, 201),
    })
    renderAt("/kyc/liveness?method=bvn", <LivenessStep />)

    expect(await screen.findByLabelText("Camera preview")).toBeInTheDocument()
    expect(screen.getByText("Step 1 of 1")).toBeInTheDocument()
    expect(await screen.findByText("Position your face inside the oval")).toBeInTheDocument()
    for (const next of ["Blink slowly", "Turn your head slightly to the left", "Now slightly to the right", "Hold still…"]) {
      await vi.advanceTimersByTimeAsync(1400)
      expect(await screen.findByText(next)).toBeInTheDocument()
    }
    await vi.advanceTimersByTimeAsync(1400)
    expect(await screen.findByText("Check your photo")).toBeInTheDocument()
    expect(calls(fetchMock, "POST", "/kyc/sessions")).toHaveLength(0)

    // Retake goes back to the prompts; nothing is sent until the photo is used.
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.click(screen.getByRole("button", { name: "Retake" }))
    expect(await screen.findByText("Position your face inside the oval")).toBeInTheDocument()
    for (let step = 0; step < 5; step++) await vi.advanceTimersByTimeAsync(1400)
    await user.click(await screen.findByRole("button", { name: "Use photo and submit" }))
    expect(await screen.findByText("Verification photos complete")).toBeInTheDocument()
    expect(stop).toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(700)
    await waitFor(() => expect(calls(fetchMock, "POST", "/kyc/sessions")).toHaveLength(1))
    expect(screen.queryByTitle("Identity verification with Didit")).not.toBeInTheDocument()
  })

  it("photographs a passport's photo page before the selfie", async () => {
    stubCamera(() => Promise.resolve(fakeStream()))
    stubScreen(false)
    serve({ ...baseRoutes, "GET /auth/me": demoMe })
    renderAt("/kyc/liveness?method=passport", <LivenessStep />)

    expect(await screen.findByRole("heading", { name: "Photo page of your passport" })).toBeInTheDocument()
    expect(screen.getByText("Step 1 of 2")).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Take photo" }))
    await user.click(screen.getByRole("button", { name: "Use photo" }))
    expect(await screen.findByRole("heading", { name: "Selfie and liveness check" })).toBeInTheDocument()
    expect(screen.getByText("Step 2 of 2")).toBeInTheDocument()
  })

  it("explains a camera problem and can carry on without the camera", async () => {
    stubCamera(() => Promise.reject(new DOMException("no", "NotFoundError")))
    stubScreen(false)
    const fetchMock = serve({
      ...baseRoutes,
      "GET /auth/me": demoMe,
      "POST /kyc/sessions": ok({ verification_id: "v-1", session_url: "" }, 201),
    })
    renderAt("/kyc/liveness?method=bvn", <LivenessStep />)

    expect(await screen.findByText("We couldn't find a camera")).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole("button", { name: "Continue without camera (demo)" }))
    await waitFor(() => expect(calls(fetchMock, "POST", "/kyc/sessions")).toHaveLength(1))
  })
})

describe("return from Didit (FR-05)", () => {
  it("syncs the verification this tab started, then shows the server's status", async () => {
    rememberVerification("v-9")
    const fetchMock = serve({
      ...baseRoutes,
      "POST /kyc/sessions/v-9/sync": ok(
        makeKycStatus({
          overall_status: "pending_review",
          method: "bvn",
          id_masked: "*******4821",
          next_action: { code: "WAIT_FOR_REVIEW", message: null, step: "identity" },
        }),
      ),
      "GET /kyc/status": ok(makeKycStatus({ overall_status: "pending_review", method: "bvn", id_masked: "*******4821" })),
    })
    renderAt("/onboarding/kyc/return?status=Approved", <KycReturnPage />)
    expect(screen.getByText("Checking your verification…")).toBeInTheDocument()
    expect(await screen.findByText("Pending review")).toBeInTheDocument()
    expect(screen.getByText(/BVN:/)).toHaveTextContent("BVN: ••4821")
    expect(screen.queryByText("Approved")).not.toBeInTheDocument()
    expect(calls(fetchMock, "POST", "/sync")).toHaveLength(1)
  })

  it("opens Identity Approved once the server approves, and continues to the setup checklist", async () => {
    rememberVerification("v-9")
    const approved = makeKycStatus({
      overall_status: "approved",
      identity_status: "approved",
      liveness_status: "approved",
      method: "bvn",
      id_masked: "*******4821",
      next_action: null,
    })
    serve({
      ...baseRoutes,
      "POST /kyc/sessions/v-9/sync": ok(approved),
      "GET /kyc/status": ok(approved),
    })
    const rendered = renderAt("/onboarding/kyc/return", <KycReturnPage />)
    const dialog = await screen.findByRole("dialog", { name: "Identity Approved" })
    expect(dialog).toHaveTextContent("Your BVN and liveness check have been authenticated by the provider.")
    expect(screen.getByRole("link", { name: "Continue to Setup Checklist" })).toHaveAttribute("href", "/setup")

    // No status card or "Approved" tag behind it; closing leaves KYC for the dashboard.
    expect(screen.queryByText("Identity verification")).not.toBeInTheDocument()
    const { router } = rendered
    await userEvent.setup().keyboard("{Escape}")
    await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"))
  })

  it("doesn't reopen on a later visit once approved", async () => {
    const approved = makeKycStatus({ overall_status: "approved", method: "bvn", next_action: null })
    serve({ ...baseRoutes, "GET /kyc/status": ok(approved) })
    const { router } = renderAt("/onboarding/kyc/return", <KycReturnPage />)
    await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })
})
