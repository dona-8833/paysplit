import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ProfileCard } from "@/features/settings/components/ProfileCard"
import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { jsonResponse, renderRoute, serveApi } from "@/test/render"

vi.mock("./resize", async (original) => ({
  ...(await original<typeof import("./resize")>()),
  squarePhoto: vi.fn(async () => "data:image/jpeg;base64,c3F1YXJl"),
}))

const ok = (body: unknown) => jsonResponse(200, body)
const PHOTO = "data:image/jpeg;base64,c3F1YXJl"
const me = ok({ id: "0842196a-0000-0000-0000-000000000000", first_name: "Ada", last_name: "Obi", email: "ada@example.com", created_at: "2024-01-15T10:00:00Z" })

function sentBody(fetchMock: ReturnType<typeof serveApi>, method: string) {
  const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/me/avatar") && init?.method === method)
  return call ? (call[1] as RequestInit).body : undefined
}

beforeEach(() => setAccessToken("jwt"))
afterEach(() => clearAccessToken())

describe("profile photo", () => {
  it("shows a placeholder until a photo is added, then saves the resized photo", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "GET /auth/me": me,
      "GET /me/avatar": ok({ avatar_url: null, updated_at: null }),
      "PUT /me/avatar": ok({ avatar_url: PHOTO, updated_at: "2026-12-12T10:00:00Z" }),
    })
    const { container } = renderRoute("/", <ProfileCard />)

    expect(await screen.findByTestId("avatar-placeholder")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Remove photo" })).not.toBeInTheDocument()
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
    await user.upload(input, new File(["raw"], "me.png", { type: "image/png" }))

    await waitFor(() => expect(sentBody(fetchMock, "PUT")).toBeDefined())
    expect(JSON.parse(String(sentBody(fetchMock, "PUT")))).toEqual({ image: PHOTO })
    await waitFor(() => expect(container.querySelector(`img[src="${PHOTO}"]`)).not.toBeNull())
    expect(screen.queryByTestId("avatar-placeholder")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Change profile photo" })).toBeInTheDocument()
  })

  it("removes the photo and goes back to the placeholder", async () => {
    const user = userEvent.setup()
    const fetchMock = serveApi({
      "GET /auth/me": me,
      "GET /me/avatar": ok({ avatar_url: PHOTO, updated_at: "2026-12-12T10:00:00Z" }),
      "DELETE /me/avatar": new Response(null, { status: 204 }),
    })
    renderRoute("/", <ProfileCard />)

    await user.click(await screen.findByRole("button", { name: "Remove photo" }))
    expect(await screen.findByTestId("avatar-placeholder")).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith("/me/avatar") && init?.method === "DELETE")).toBe(true)
    expect(screen.getByRole("button", { name: "Add profile photo" })).toBeInTheDocument()
  })

  it("refuses a file that isn't an image", async () => {
    const user = userEvent.setup({ applyAccept: false })
    serveApi({ "GET /auth/me": me, "GET /me/avatar": ok({ avatar_url: null, updated_at: null }) })
    const { container } = renderRoute("/", <ProfileCard />)
    await screen.findByTestId("avatar-placeholder")
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, new File(["x"], "notes.txt", { type: "text/plain" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose an image file")
  })
})
