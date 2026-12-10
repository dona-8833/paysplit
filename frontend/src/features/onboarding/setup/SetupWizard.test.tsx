import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { makeSchedule } from "@/test/fixtures/salary-account"
import { mockApi, renderRoute } from "@/test/render"

import { SetupWizard } from "./SetupWizard"

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

describe("setup wizard income step (FR-08 salary_date)", () => {
  it("saves the expected payday to the server before moving on", async () => {
    setAccessToken("jwt")
    // The wallet step's checkbox measures itself.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    const fetchMock = mockApi({
      "/me/onboarding": [200, makeOnboarding()],
      "/me/salary-schedule": [200, makeSchedule({ expected_salary_day: 25 })],
    })
    renderRoute("/setup", <SetupWizard />)
    const user = userEvent.setup()

    expect(await screen.findByText("If a month is shorter, we'll use its last day.")).toBeInTheDocument()
    await user.type(screen.getByLabelText("Employer"), "Talent Nation")
    await user.type(screen.getByLabelText("Monthly Salary Amount"), "850000")
    await user.selectOptions(screen.getByLabelText("Expected Payday Day of Month"), "25")
    await user.click(screen.getByRole("button", { name: "Next" }))

    expect(await screen.findByText("Create First Wallet")).toBeInTheDocument()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!
    expect(String(put[0])).toContain("/me/salary-schedule")
    expect(JSON.parse(String(put[1]?.body))).toEqual({ expected_salary_day: 25 })
  })
})
