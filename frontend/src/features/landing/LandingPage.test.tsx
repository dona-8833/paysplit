import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { MemoryRouter } from "react-router"

import { LandingPage } from "./LandingPage"

describe("PaySplit landing page", () => {
  it("shows the hero, store badges and sign-up / login entry points", () => {
    const markup = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(LandingPage)),
    )

    expect(markup).toContain("We automate")
    expect(markup).toContain("financial clarity.")
    expect(markup).toContain("App Store")
    expect(markup).toContain("Google play")
    expect(markup).toContain('href="/signup"')
    expect(markup).toContain('href="/login"')
  })
})
