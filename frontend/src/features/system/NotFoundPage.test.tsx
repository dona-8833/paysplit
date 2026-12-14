import { screen } from "@testing-library/react"
import { isValidElement } from "react"
import { describe, expect, it } from "vitest"

import { router } from "@/app/router"
import { renderRoutes } from "@/test/render"

import { NotFoundPage } from "./NotFoundPage"

describe("NotFoundPage", () => {
  it("is what the router shows for any unknown address", () => {
    const last = router.routes[0].children!.at(-1)!
    expect(last.path).toBe("*")
    expect(isValidElement(last.element) && last.element.type).toBe(NotFoundPage)
  })

  it("says the page wasn't found and links home when signed out", async () => {
    renderRoutes([{ path: "*", element: <NotFoundPage /> }], "/no-such-page")
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Go to home page" })).toHaveAttribute("href", "/")
    expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument()
  })
})
