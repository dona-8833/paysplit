import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { mockApi, renderRoute } from "@/test/render"

import { resetRules } from "../store"
import { RuleFormModal } from "./RuleFormModal"

afterEach(() => {
  clearAccessToken()
  resetRules()
  vi.unstubAllGlobals()
})

describe("creating a split rule", () => {
  it("offers a draft while activation is locked, and won't activate", async () => {
    setAccessToken("jwt")
    mockApi({ "/me/onboarding": [200, makeOnboarding()] })
    const onClose = vi.fn()
    renderRoute("/split-rules", <RuleFormModal open onClose={onClose} />)

    expect(await screen.findByRole("link", { name: "How to unlock" })).toHaveAttribute("href", "/kyc/identity")
    expect(screen.getByRole("button", { name: "Save as Draft" })).toBeInTheDocument()
    const activate = screen.getByRole("button", { name: "Activate Split Rule" })
    expect(activate).toHaveAttribute("aria-disabled", "true")

    await userEvent.click(activate)
    expect(onClose).not.toHaveBeenCalled()
  })

  it("activates directly once the server allows it", async () => {
    setAccessToken("jwt")
    const allowed = { allowed: true, reason_code: null, message: null, unlock_step: null }
    mockApi({ "/me/onboarding": [200, makeOnboarding({ capabilities: { activate_split_rule: allowed } })] })
    renderRoute("/split-rules", <RuleFormModal open onClose={vi.fn()} />)

    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Activate Split Rule" })).not.toHaveAttribute("aria-disabled"),
    )
    expect(screen.queryByRole("button", { name: "Save as Draft" })).not.toBeInTheDocument()
  })
})
