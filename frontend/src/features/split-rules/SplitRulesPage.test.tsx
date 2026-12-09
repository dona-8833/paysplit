import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router"
import { afterEach, describe, expect, it } from "vitest"

import { withQueryClient } from "@/test/render"

import { SplitRulesPage } from "./SplitRulesPage"
import { resetRules, toggleRulePaused } from "./store"

const render = (url = "/split-rules") =>
  renderToStaticMarkup(withQueryClient(createElement(MemoryRouter, { initialEntries: [url] }, createElement(SplitRulesPage))))

afterEach(resetRules)

describe("split rules page", () => {
  it("summarises the allocation and lists rules with their destinations", () => {
    const markup = render()
    expect(markup).toContain("₦850,000")
    expect(markup).toContain("72% of Salary")
    expect(markup).toContain("₦237,500 unallocated")
    expect(markup).toContain("Funke Adebayo (Zenith Bank PLC)")
    expect(markup).toContain("Emergency Buffer (wallet)")
    expect(markup).toContain("Showing 7 of 7 activity entries")
  })

  it("leaves paused rules out of the allocation", () => {
    toggleRulePaused("rent-contribution")
    expect(render()).toContain("₦357,500 unallocated")
    expect(render("/split-rules?type=paused")).toContain("Showing 2 of 2 activity entries")
  })
})
