import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeKycStatus } from "@/test/fixtures/kyc"
import { jsonResponse, mockApi, renderRoute } from "@/test/render"

import { KycStatusCard } from "./KycStatusCard"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

const inReview = makeKycStatus({ overall_status: "pending_review", next_action: { code: "WAIT_FOR_REVIEW", message: null, step: "identity" } })

describe("check again while in review", () => {
  it("asks the provider again and shows the approval", async () => {
    setAccessToken("jwt")
    const approved = makeKycStatus({ overall_status: "approved", next_action: null })
    let decided = false
    const fetchMock = mockApi({
      "/kyc/status": () => jsonResponse(200, decided ? approved : inReview),
      "/kyc/status/refresh": () => {
        decided = true
        return jsonResponse(200, approved)
      },
    })
    renderRoute("/", <KycStatusCard />)

    await userEvent.click(await screen.findByRole("button", { name: "Check again" }))
    expect(await screen.findByText("Approved")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Check again" })).not.toBeInTheDocument()
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")
    expect(posts.map(([input]) => new URL(String(input)).pathname.endsWith("/kyc/status/refresh"))).toEqual([true])
  })

  it("says when it's still in review", async () => {
    setAccessToken("jwt")
    mockApi({ "/kyc/status": [200, inReview], "/kyc/status/refresh": () => jsonResponse(200, inReview) })
    renderRoute("/", <KycStatusCard />)

    await userEvent.click(await screen.findByRole("button", { name: "Check again" }))
    expect(await screen.findByText("Still in review. We'll update this as soon as it's decided.")).toBeInTheDocument()
  })

  it("isn't offered once approved", async () => {
    setAccessToken("jwt")
    mockApi({ "/kyc/status": [200, makeKycStatus({ overall_status: "approved", next_action: null })] })
    renderRoute("/", <KycStatusCard />)
    expect(await screen.findByText("Approved")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Check again" })).not.toBeInTheDocument()
  })
})
