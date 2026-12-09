import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { getToasts, resetToasts } from "@/lib/toast"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { mockApi, renderRoute } from "@/test/render"

import { LockedAction } from "./LockedAction"

afterEach(() => {
  clearAccessToken()
  resetToasts()
  vi.unstubAllGlobals()
})

function renderActivate(onClick = vi.fn(), display?: "inline" | "compact") {
  renderRoute(
    "/split-rules",
    <LockedAction action="activate_split_rule" display={display}>
      <button type="button" onClick={onClick}>
        Activate Split Rule
      </button>
    </LockedAction>,
  )
  return onClick
}

describe("LockedAction", () => {
  it("renders the button untouched when the server allows the action", async () => {
    setAccessToken("jwt")
    mockApi({ "/me/onboarding": [200, makeOnboarding({ capabilities: { activate_split_rule: makeOnboarding().capabilities.view_dashboard } })] })
    const onClick = renderActivate()

    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Activate Split Rule" })).not.toHaveAttribute("aria-disabled"),
    )
    await userEvent.click(screen.getByRole("button", { name: "Activate Split Rule" }))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it("keeps a locked button focusable, explains why and links to the unlocking step", async () => {
    setAccessToken("jwt")
    mockApi({ "/me/onboarding": [200, makeOnboarding()] })
    const onClick = renderActivate()

    const note = await screen.findByText("Verify your identity to activate split rules.")
    const button = screen.getByRole("button", { name: "Activate Split Rule" })
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(button).not.toBeDisabled()
    expect(button).toHaveAccessibleDescription("Verify your identity to activate split rules.")
    expect(note.closest("p")).toContainElement(screen.getByRole("link", { name: "How to unlock" }))
    expect(screen.getByRole("link", { name: "How to unlock" })).toHaveAttribute("href", "/kyc/identity")

    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
    expect(getToasts()).toEqual([
      expect.objectContaining({
        message: "Verify your identity to activate split rules.",
        action: { label: "How to unlock", to: "/kyc/identity" },
      }),
    ])
  })

  it("falls back to local copy when the server sends no message", async () => {
    setAccessToken("jwt")
    mockApi({ "/me/onboarding": [200, makeOnboarding()] })
    renderRoute(
      "/wallet/1",
      <LockedAction action="move_wallet_to_salary" display="compact">
        <button type="button">Move</button>
      </LockedAction>,
    )

    const button = await screen.findByRole("button", { name: "Move" })
    await vi.waitFor(() =>
      expect(button).toHaveAccessibleDescription("Verify your identity to move money to your salary account."),
    )
  })

  it("treats the action as locked while onboarding is loading", () => {
    setAccessToken("jwt")
    mockApi({ "/me/onboarding": () => new Promise<Response>(() => {}) })
    const onClick = renderActivate()

    const button = screen.getByRole("button", { name: "Activate Split Rule" })
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText("Checking what you can do…")).toBeInTheDocument()
    button.click()
    expect(onClick).not.toHaveBeenCalled()
  })
})
