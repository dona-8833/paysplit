import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { forgetHashToken } from "@/lib/hash-token"
import { apiErrorBody, mockApi, renderRoute, renderRoutes, sentBody } from "@/test/render"

import { ForgotPasswordModal } from "./ForgotPasswordModal"
import { LoginModal } from "./LoginModal"
import { ResetPasswordModal } from "./ResetPasswordModal"

const TOKEN = "reset-token-abcdefghijklmnopqrstuvwxyz"

afterEach(() => {
  vi.unstubAllGlobals()
  forgetHashToken()
  window.history.replaceState(null, "", "/")
})

function openResetLink() {
  window.history.replaceState(null, "", `/reset-password#token=${TOKEN}`)
  return renderRoute("/reset-password", <ResetPasswordModal />)
}

describe("forgot password", () => {
  it("opens from the login modal with the typed email", async () => {
    mockApi({ "/auth/refresh": [401, apiErrorBody("INVALID_REFRESH_TOKEN", "Ended")] })
    renderRoutes(
      [
        { path: "/login", element: <LoginModal /> },
        { path: "/forgot-password", element: <ForgotPasswordModal /> },
      ],
      "/login",
    )
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com")
    await userEvent.click(screen.getByRole("link", { name: "Forgot password" }))

    expect(await screen.findByRole("heading", { name: "Forgot password?" })).toBeInTheDocument()
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com")
  })

  it("sends the link and shows the same answer for any email", async () => {
    const fetchMock = mockApi({ "/auth/forgot-password": [202, { reset: "sent" }] })
    renderRoute("/forgot-password", <ForgotPasswordModal />)

    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }))
    expect(await screen.findByText("Enter your email")).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText("Email"), " ada@example.com ")
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }))

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument()
    expect(screen.getByRole("dialog")).toHaveTextContent("If ada@example.com has a PaySplit account")
    expect(sentBody(fetchMock)).toEqual({ email: "ada@example.com" })
  })
})

describe("reset password", () => {
  it("takes the token from the link, removes it from the address bar and sets the password", async () => {
    const fetchMock = mockApi({
      "/auth/reset-password/check": [200, { valid: true, email_masked: "a***@example.com" }],
      "/auth/reset-password": () => new Response(null, { status: 204 }),
    })
    openResetLink()
    expect(window.location.hash).toBe("")

    expect(await screen.findByText("For a***@example.com")).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText("New Password"), "onlyletters")
    await userEvent.type(screen.getByLabelText("Confirm Password"), "onlyletters")
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }))
    expect(await screen.findByText("Password must contain at least one number")).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText("New Password"))
    await userEvent.type(screen.getByLabelText("New Password"), "difference2")
    await userEvent.clear(screen.getByLabelText("Confirm Password"))
    await userEvent.type(screen.getByLabelText("Confirm Password"), "difference2")
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }))

    expect(await screen.findByRole("heading", { name: "Password updated" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login")
    expect(sentBody(fetchMock, 0)).toEqual({ token: TOKEN })
    expect(sentBody(fetchMock, 1)).toEqual({
      token: TOKEN,
      new_password: "difference2",
      confirm_password: "difference2",
    })
  })

  it("offers a new link when the link is used or expired", async () => {
    mockApi({
      "/auth/reset-password/check": [400, apiErrorBody("RESET_LINK_INVALID", "This reset link isn't valid or has expired.")],
    })
    openResetLink()
    expect(await screen.findByRole("heading", { name: "This link has expired" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Send a new link" })).toHaveAttribute("href", "/forgot-password")
  })

  it("treats a link without a token as expired, without calling the server", async () => {
    const fetchMock = mockApi({})
    renderRoute("/reset-password", <ResetPasswordModal />)
    expect(await screen.findByRole("heading", { name: "This link has expired" })).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled())
  })
})
