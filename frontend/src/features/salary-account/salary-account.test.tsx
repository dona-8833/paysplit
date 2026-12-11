import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { RestrictionNotice } from "@/components/common/RestrictionNotice"
import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { ALLOWED, makeOnboarding } from "@/test/fixtures/onboarding"
import { makeSalaryAccount, makeSchedule } from "@/test/fixtures/salary-account"
import { apiErrorBody, jsonResponse, mockFetch, renderRoute } from "@/test/render"

import { SalaryAccountView } from "./components/SalaryAccountView"
import { ExpectedSalary, SalaryDayForm } from "./components/SalarySchedule"
import { salaryAccountPollInterval, salarySetupPollDelay } from "./hooks"
import { shareText, toSalaryAccount } from "./types"

type Reply = Response | (() => Response)

/** Answers by "METHOD /path-suffix"; an array replies in turn (the last one repeats). */
function serve(routes: Record<string, Reply | Reply[]>) {
  const fetchMock = mockFetch()
  const counters: Record<string, number> = {}
  fetchMock.mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname
    const method = init?.method ?? "GET"
    const key = Object.keys(routes).find((route) => {
      const [m, suffix] = route.split(" ")
      return m === method && path.endsWith(suffix)
    })
    if (!key) return jsonResponse(404, apiErrorBody("NOT_FOUND", "Not found"))
    const list = ([] as Reply[]).concat(routes[key])
    const reply = list[Math.min(counters[key] ?? 0, list.length - 1)]
    counters[key] = (counters[key] ?? 0) + 1
    return typeof reply === "function" ? reply() : reply.clone()
  })
  return fetchMock
}

const ok = (body: unknown, status = 200) => jsonResponse(status, body)
const kycApproved = ok(makeOnboarding({ capabilities: { request_salary_account: ALLOWED, view_salary_account: ALLOWED } }))

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("salary account states (FR-07)", () => {
  it("asks for the provider's fields, keeps sensitive ones out of autofill and clears them after submitting", async () => {
    const fields = [
      { key: "bvn", label: "BVN", type: "number", required: true, pattern: "\\d{11}", sensitive: true },
      { key: "employer", label: "Employer", type: "text", required: false, sensitive: false },
    ]
    const fetchMock = serve({
      "GET /me/onboarding": kycApproved,
      "GET /salary-account": ok(makeSalaryAccount({ status: "not_requested", account_number: null, required_fields: fields })),
      "POST /salary-account": ok(makeSalaryAccount({ status: "pending", account_number: null }), 201),
    })
    renderRoute("/salary-account", <SalaryAccountView />)
    const user = userEvent.setup()

    const bvn = await screen.findByLabelText("BVN *")
    expect(bvn).toHaveAttribute("autocomplete", "off")
    await user.click(screen.getByRole("button", { name: "Request account" }))
    expect(await screen.findByText("Enter your bvn")).toBeInTheDocument()

    await user.type(bvn, "123")
    await user.click(screen.getByRole("button", { name: "Request account" }))
    expect(await screen.findByText("Check your bvn")).toBeInTheDocument()

    await user.clear(bvn)
    await user.type(bvn, "12345678901")
    await user.click(screen.getByRole("button", { name: "Request account" }))

    expect(await screen.findByText("Opening your salary account")).toBeInTheDocument()
    expect(screen.getByText(/This usually takes a few minutes/)).toBeInTheDocument()
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!
    expect(new Headers(post[1]?.headers).get("Idempotency-Key")).toBeTruthy()
    expect(JSON.parse(String(post[1]?.body))).toEqual({ fields: { bvn: "12345678901", employer: "" } })
  })

  it("shows field errors from a 422 next to the field", async () => {
    const fields = [{ key: "bvn", label: "BVN", type: "text", required: true, sensitive: true }]
    serve({
      "GET /me/onboarding": kycApproved,
      "GET /salary-account": ok(makeSalaryAccount({ status: "not_requested", account_number: null, required_fields: fields })),
      "POST /salary-account": jsonResponse(422, apiErrorBody("VALIDATION_ERROR", "Invalid", { bvn: "This BVN doesn't match your name" })),
    })
    renderRoute("/salary-account", <SalaryAccountView />)
    const user = userEvent.setup()
    const bvn = await screen.findByLabelText("BVN *")
    await user.type(bvn, "12345678901")
    await user.click(screen.getByRole("button", { name: "Request account" }))
    expect(await screen.findByText("This BVN doesn't match your name")).toBeInTheDocument()
    expect(bvn).toHaveValue("")
  })

  it("says the account is being set up when no details are needed", async () => {
    serve({
      "GET /me/onboarding": kycApproved,
      "GET /salary-account": ok(makeSalaryAccount({ status: "not_requested", account_number: null })),
    })
    renderRoute("/salary-account", <SalaryAccountView />)
    expect(await screen.findByText("We're creating your salary account")).toBeInTheDocument()
    expect(screen.getByText("This starts automatically after your ID is verified.")).toBeInTheDocument()
  })

  it("sends the user to the profile step when the provider needs more profile details", async () => {
    serve({
      "GET /me/onboarding": kycApproved,
      "GET /salary-account": ok(
        makeSalaryAccount({
          status: "failed",
          account_number: null,
          next_action: {
            code: "COMPLETE_PROFILE",
            message: "Add your phone number to finish creating your account.",
          },
        }),
      ),
    })
    renderRoute("/salary-account", <SalaryAccountView />)
    expect(await screen.findByText("Add your phone number to finish creating your account.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Complete profile" })).toHaveAttribute("href", "/kyc/profile")
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument()
  })

  it("marks a Paystack test-mode account, and only that", async () => {
    serve({
      "GET /me/onboarding": kycApproved,
      "GET /salary-account": ok(makeSalaryAccount({ is_test: true, bank_name: "Test Bank" })),
    })
    const { unmount } = renderRoute("/salary-account", <SalaryAccountView />)
    expect(await screen.findByText("Test account")).toBeInTheDocument()
    expect(screen.getByText("Test mode: pay in from Paystack's demo bank")).toBeInTheDocument()
    unmount()

    serve({
      "GET /me/onboarding": kycApproved,
      "GET /salary-account": ok(makeSalaryAccount({ is_test: false })),
    })
    renderRoute("/salary-account", <SalaryAccountView />)
    expect(await screen.findByText("0123456789")).toBeInTheDocument()
    expect(screen.queryByText("Test account")).not.toBeInTheDocument()
    expect(screen.queryByText(/Test mode/)).not.toBeInTheDocument()
  })

  it("offers Retry and support when provisioning failed", async () => {
    const fetchMock = serve({
      "GET /me/onboarding": kycApproved,
      "GET /salary-account": ok(
        makeSalaryAccount({ status: "failed", account_number: null, next_action: { code: "RETRY", message: "Our bank partner is unavailable." } }),
      ),
      "POST /salary-account/retry": ok(makeSalaryAccount({ status: "pending", account_number: null })),
    })
    renderRoute("/salary-account", <SalaryAccountView />)
    expect(await screen.findByText("Our bank partner is unavailable.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Contact support" })).toHaveAttribute("href", expect.stringContaining("mailto:"))
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry" }))
    expect(await screen.findByText("Opening your salary account")).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/salary-account/retry"))).toBe(true)
  })

  it("explains a suspended account with a support link", async () => {
    serve({
      "GET /me/onboarding": kycApproved,
      "GET /salary-account": ok(makeSalaryAccount({ status: "suspended", account_number: null })),
    })
    renderRoute("/salary-account", <SalaryAccountView />)
    expect(await screen.findByText("Your salary account is suspended")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Contact support" })).toBeInTheDocument()
  })

  it("shows the active account, copies the share text and shares it", async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal("navigator", { ...navigator, share })
    // userEvent installs its own clipboard; spy on it after setup.
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, "writeText")
    serve({ "GET /me/onboarding": kycApproved, "GET /salary-account": ok(makeSalaryAccount()) })
    renderRoute("/salary-account", <SalaryAccountView />)

    expect(await screen.findByText("0123456789")).toBeInTheDocument()
    expect(screen.getByText("Ada Obi")).toBeInTheDocument()
    expect(screen.getByText("PaySplit Bank")).toBeInTheDocument()
    const text = "Please pay my salary into: Account name Ada Obi, Account number 0123456789, Bank PaySplit Bank"
    expect(screen.getByText(text)).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Copy account number" }))
    expect(writeText).toHaveBeenLastCalledWith("0123456789")
    expect(await screen.findByText("Account number copied")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Copy all payment details" }))
    expect(writeText).toHaveBeenLastCalledWith(text)

    await user.click(screen.getByRole("button", { name: "Share account details" }))
    expect(share).toHaveBeenCalledWith({ title: "My salary account", text })
  })

  it("copies instead when the browser can't share", async () => {
    vi.stubGlobal("navigator", { ...navigator, share: undefined })
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, "writeText")
    serve({ "GET /me/onboarding": kycApproved, "GET /salary-account": ok(makeSalaryAccount()) })
    renderRoute("/salary-account", <SalaryAccountView />)
    await user.click(await screen.findByRole("button", { name: "Share account details" }))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Please pay my salary into"))
    expect(await screen.findByText("Payment details copied. Paste them to your employer.")).toBeInTheDocument()
  })

  it("doesn't ask the server before the user may request an account", async () => {
    const fetchMock = serve({ "GET /me/onboarding": ok(makeOnboarding()) })
    renderRoute("/salary-account", <SalaryAccountView />)
    expect(await screen.findByText("Salary account is locked")).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/salary-account"))).toBe(false)
  })
})

describe("salary account data", () => {
  it("checks on a new account every 10 s for two minutes, then every minute", () => {
    expect(salarySetupPollDelay(0)).toBe(10_000)
    expect(salarySetupPollDelay(119_000)).toBe(10_000)
    expect(salarySetupPollDelay(120_000)).toBe(60_000)
  })

  it("reads is_test only when the server says true", () => {
    expect(toSalaryAccount({ status: "active", is_test: true }).is_test).toBe(true)
    expect(toSalaryAccount({ status: "active", is_test: "yes" }).is_test).toBe(false)
    expect(toSalaryAccount({ status: "active" }).is_test).toBe(false)
  })

  it("polls every 10 s for two minutes while pending, then every minute", () => {
    expect(salaryAccountPollInterval("pending", 0, 60_000)).toBe(10_000)
    expect(salaryAccountPollInterval("pending", 0, 3 * 60_000)).toBe(60_000)
    expect(salaryAccountPollInterval("active", 0, 0)).toBe(false)
  })

  it("reads the backend's flat schedule fields as well as the documented nested ones", () => {
    const flat = toSalaryAccount({
      status: "active",
      account_name: "Ada Obi",
      account_number: "0123456789",
      bank_name: "PaySplit Bank",
      required_fields: [],
      next_action: { code: "NONE", message: "Your salary account is ready." },
      expected_salary_day: 28,
      next_expected_salary_date: "2026-12-28",
      next_expected_split_date: "2026-12-28",
      cycle_status: "upcoming",
    })
    expect(flat.schedule).toEqual(makeSchedule())
    expect(shareText(flat)).toBe("Please pay my salary into: Account name Ada Obi, Account number 0123456789, Bank PaySplit Bank")
  })
})

describe("expected salary date (FR-08)", () => {
  it("saves the day and explains short months", async () => {
    const fetchMock = serve({
      "GET /me/salary-schedule": ok(makeSchedule({ expected_salary_day: null, next_expected_salary_date: null, cycle_status: null })),
      "PUT /me/salary-schedule": ok(makeSchedule({ expected_salary_day: 31, next_expected_salary_date: "2026-12-31" })),
    })
    renderRoute("/settings", <SalaryDayForm />)
    const user = userEvent.setup()
    const select = await screen.findByLabelText("Expected salary day")
    expect(select).toHaveAccessibleDescription("If a month is shorter, we'll use its last day.")
    expect(within(select).getAllByRole("option")).toHaveLength(32)

    await user.selectOptions(select, "31")
    await user.click(screen.getByRole("button", { name: "Save salary day" }))
    expect(await screen.findByText("Salary day saved.")).toBeInTheDocument()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!
    expect(JSON.parse(String(put[1]?.body))).toEqual({ expected_salary_day: 31 })
  })

  it("always calls the date expected and never shows an awaited salary as success", async () => {
    serve({ "GET /me/salary-schedule": ok(makeSchedule({ next_expected_salary_date: "2027-01-28", cycle_status: "awaited" })) })
    renderRoute("/dashboard", <ExpectedSalary />)
    expect(await screen.findByText(/Next expected salary:/)).toHaveTextContent("Next expected salary:")
    expect(screen.getByText("Salary for December hasn't arrived yet")).not.toHaveClass("text-[#3f7a4c]")
    expect(screen.getByRole("button", { name: /^Estimate:/ })).toBeInTheDocument()
    expect(screen.queryByText("Salary received")).not.toBeInTheDocument()
  })

  it("prompts for the day when none is set", async () => {
    serve({ "GET /me/salary-schedule": ok(makeSchedule({ expected_salary_day: null, next_expected_salary_date: null })) })
    renderRoute("/dashboard", <ExpectedSalary />)
    expect(await screen.findByRole("link", { name: "Set your salary day" })).toHaveAttribute("href", "/settings/salary-account#salary-schedule")
  })
})

describe("restriction notice (FR-06)", () => {
  it("shows the limit reset date and the available amount in naira", async () => {
    serve({ "GET /me/profile": ok({ country_code: "NG" }) })
    const { unmount } = renderRoute(
      "/",
      <RestrictionNotice restriction={{ code: "LIMIT_EXCEEDED", message: "Over your limit.", next: { kind: "limit_resets", resetsAt: "2026-12-31T23:30:00Z" } }} />,
    )
    await waitFor(() => expect(screen.getByText(/Limit resets on/)).toHaveTextContent(/2027|January/))
    unmount()

    renderRoute(
      "/",
      <RestrictionNotice restriction={{ code: "INSUFFICIENT_FUNDS", message: "Not enough.", next: { kind: "available", availableMinor: 1_250_050 } }} />,
    )
    expect(screen.getByText(/Available:/)).toHaveTextContent("Available: ₦12,500.50")
  })
})
