import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router"
import { afterEach, describe, expect, it } from "vitest"

import { withQueryClient } from "@/test/render"

import { resetProfile, setNotification, updateProfile } from "@/lib/profile"
import { SettingsPage } from "./SettingsPage"

const render = () => renderToStaticMarkup(withQueryClient(createElement(MemoryRouter, null, createElement(SettingsPage))))

afterEach(resetProfile)

describe("settings page", () => {
  it("shows the profile, account, wallets and preferences", () => {
    const markup = render()
    expect(markup).toContain("Paul Clarke")
    expect(markup).toContain("USER0842196")
    expect(markup).toContain("January 2024")
    // Account details come from the server once the salary account exists; no placeholder number.
    expect(markup).not.toContain("1029384756")
    expect(markup).toContain('aria-label="Loading salary account"')
    // Wallets come from GET /wallets; nothing is listed before it answers.
    expect(markup).toContain("No wallets yet.")
    expect(markup).toContain('value="Talent Nation"')
    expect(markup).toContain("Last updated 24.04.2024")
  })

  it("reflects profile and notification changes", () => {
    updateProfile({ firstName: "Paula" })
    setNotification("push", "summary", true)
    const markup = render()
    expect(markup).toContain("Paula Clarke")
    expect(markup.match(/role="switch"[^>]*data-state="checked"/g)).toHaveLength(4)
  })
})
