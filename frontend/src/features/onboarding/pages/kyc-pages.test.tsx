import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { COUNTRIES, DOCUMENT_CONFIG, NIGERIA_CONFIG, makeKycStatus, makeProfile } from "@/test/fixtures/kyc"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { apiErrorBody, jsonResponse, mockFetch, renderRoutes } from "@/test/render"

import { navigation } from "../didit"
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

describe("identity method (FR-04)", () => {
  it("offers BVN and NIN from the config and requires a choice", async () => {
    serve(baseRoutes)
    const { router } = renderAt("/kyc/identity", <IdentityStep />)
    const bvn = await screen.findByRole("radio", { name: /Bank Verification Number \(BVN\)/ })
    expect(screen.getAllByRole("radio")).toHaveLength(2)
    expect(screen.getByText("You'll enter your 11-digit BVN in the next step")).toBeInTheDocument()
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: "Continue" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose the ID you want to verify with")

    await user.click(bvn)
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/kyc/liveness"))
    expect(router.state.location.search).toBe("?method=bvn")
  })

  it("skips the choice when only the ID document is offered", async () => {
    serve({ ...baseRoutes, "GET /kyc/config": ok(DOCUMENT_CONFIG) })
    const { router } = renderAt("/kyc/identity", <IdentityStep />)
    expect(await screen.findByText("Government ID")).toBeInTheDocument()
    expect(screen.getByText("National ID card, international passport or driver's licence")).toBeInTheDocument()
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole("button", { name: "Continue" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/kyc/liveness"))
    expect(router.state.location.search).toBe("?method=document")
  })

  it("continues an open verification instead of starting over", async () => {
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
    renderAt("/kyc/identity", <IdentityStep />)
    expect(await screen.findByRole("link", { name: "Continue verification" })).toHaveAttribute(
      "href",
      "/kyc/liveness?method=nin",
    )
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()
  })
})

function stubCamera(getUserMedia: () => Promise<MediaStream>) {
  vi.stubGlobal("navigator", {
    ...navigator,
    permissions: undefined,
    mediaDevices: { getUserMedia: vi.fn(getUserMedia) },
  })
}

const fakeStream = () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream

describe("verify with Didit (FR-04)", () => {
  it("explains the document scan when verifying with an ID document", async () => {
    serve({ ...baseRoutes, "GET /kyc/config": ok(DOCUMENT_CONFIG) })
    renderAt("/kyc/liveness?method=document", <LivenessStep />)
    expect(await screen.findByText(/will scan your ID document and take a short selfie video/)).toBeInTheDocument()
    expect(screen.getByText(/take photos of your ID document/)).toBeInTheDocument()
    expect(screen.getByText(/processes your ID document, photos and a video of your face/)).toBeInTheDocument()
    expect(screen.queryByText(/BVN|NIN/)).not.toBeInTheDocument()
  })

  it("explains camera problems before opening Didit", async () => {
    stubCamera(() => Promise.reject(new DOMException("no", "NotFoundError")))
    const fetchMock = serve(baseRoutes)
    renderAt("/kyc/liveness?method=bvn", <LivenessStep />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Start verification" }))
    expect(await screen.findByText("We couldn't find a camera")).toBeInTheDocument()
    expect(calls(fetchMock, "POST", "/kyc/sessions")).toHaveLength(0)
  })

  it("starts a session with one idempotency key, reused on a network retry, and embeds it", async () => {
    stubCamera(() => Promise.resolve(fakeStream()))
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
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
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Start verification" }))

    const frame = await screen.findByTitle("Identity verification with Didit")
    expect(frame).toHaveAttribute("src", session.session_url)
    expect(frame.getAttribute("allow")).toContain("camera")
    expect(screen.getByRole("link", { name: /Open in a new tab/ })).toHaveAttribute("target", "_blank")

    const posts = calls(fetchMock, "POST", "/kyc/sessions")
    expect(posts).toHaveLength(2)
    const keys = posts.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"))
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    expect(JSON.parse(String(posts[0][1]?.body))).toEqual({ method: "bvn" })
  })

  it("redirects to Didit on small screens", async () => {
    stubCamera(() => Promise.resolve(fakeStream()))
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    const assign = vi.spyOn(navigation, "assign").mockImplementation(() => undefined)
    serve({
      ...baseRoutes,
      "POST /kyc/sessions": ok({ verification_id: "v-1", session_url: "https://verify.didit.me/s/1" }, 201),
    })
    renderAt("/kyc/liveness?method=nin", <LivenessStep />)
    await userEvent.setup().click(await screen.findByRole("button", { name: "Start verification" }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://verify.didit.me/s/1"))
    expect(screen.queryByTitle("Identity verification with Didit")).not.toBeInTheDocument()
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
    expect(screen.getByText(/BVN:/)).toHaveTextContent("BVN: *******4821")
    expect(screen.queryByText("Approved")).not.toBeInTheDocument()
    expect(calls(fetchMock, "POST", "/sync")).toHaveLength(1)
  })
})
