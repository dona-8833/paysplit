import { act, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { KYC_RETURN_MESSAGE } from "../didit"
import { DiditLauncher } from "./DiditLauncher"

afterEach(() => vi.unstubAllGlobals())

function post(data: unknown, origin: string, source: MessageEventSource | null) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data, origin, source }))
  })
}

describe("DiditLauncher", () => {
  it("only treats our own return page inside the frame as finished", () => {
    const onFinished = vi.fn()
    render(<DiditLauncher sessionUrl="https://verify.didit.me/s/1" onFinished={onFinished} />)
    const frame = screen.getByTitle<HTMLIFrameElement>("Identity verification with Didit")

    // Didit (another origin) or another window saying "done" is ignored.
    post({ type: KYC_RETURN_MESSAGE }, "https://verify.didit.me", frame.contentWindow)
    post({ type: KYC_RETURN_MESSAGE }, window.location.origin, window)
    post({ type: "status", status: "Approved" }, window.location.origin, frame.contentWindow)
    expect(onFinished).not.toHaveBeenCalled()

    post({ type: KYC_RETURN_MESSAGE }, window.location.origin, frame.contentWindow)
    expect(onFinished).toHaveBeenCalledTimes(1)
  })

  it("offers I've finished and refuses non-https links", () => {
    const onFinished = vi.fn()
    const { rerender } = render(<DiditLauncher sessionUrl="https://verify.didit.me/s/1" onFinished={onFinished} />)
    act(() => screen.getByRole("button", { name: "I've finished" }).click())
    expect(onFinished).toHaveBeenCalled()

    rerender(<DiditLauncher sessionUrl="javascript:alert(1)" onFinished={onFinished} />)
    expect(screen.getByRole("alert")).toHaveTextContent("couldn't open the verification")
    expect(screen.queryByTitle("Identity verification with Didit")).not.toBeInTheDocument()
  })
})
