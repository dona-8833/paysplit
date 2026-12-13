import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import { makeBeneficiary, makeWallet } from "@/test/fixtures/destinations"
import { ALLOWED, makeOnboarding } from "@/test/fixtures/onboarding"
import { makeRuleDetail, makeRulesOverview } from "@/test/fixtures/split-rules"
import { jsonResponse, renderRoute, serveApi } from "@/test/render"

import { RuleFormModal } from "./RuleFormModal"

const ok = (body: unknown, status = 200) => jsonResponse(status, body)
const fail = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  jsonResponse(status, { error: { code, message: "Refused", fields: null, details: null, ...extra } })

const callsTo = (fetchMock: ReturnType<typeof serveApi>, method: string, suffix: string) =>
  fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? "GET") === method && new URL(String(input)).pathname.endsWith(suffix),
  )
const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body))

function api(overrides: Record<string, Response | Response[]> = {}, activate = ALLOWED) {
  return serveApi({
    "GET /me/onboarding": ok(makeOnboarding({ capabilities: { activate_split_rule: activate } })),
    "GET /wallets": ok([
      makeWallet(),
      makeWallet({ id: "w2", name: "Rainy Day", linked_rule: { id: "r9", name: "Rainy rule", method: "fixed", value: 1, priority: 1, status: "active" } }),
    ]),
    "GET /beneficiaries": ok([makeBeneficiary()]),
    "GET /split-rules/summary": ok(
      makeRulesOverview({ warnings: [{ code: "OVER_100", message: "Your active rules add up to 115% of your salary. Lower-priority rules may be skipped." }] }),
    ),
    "POST /split-rules": ok(makeRuleDetail({ id: "new", status: "draft" }), 201),
    "POST /split-rules/new/activate": ok(makeRuleDetail({ id: "new", status: "active" })),
    ...overrides,
  })
}

async function fillFixedRule(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Rule Name *"), "Trip savings")
  await screen.findByRole("option", { name: /^Dec Trip Fund/ })
  await user.selectOptions(screen.getByLabelText("Select Wallet *"), "w1")
  await user.type(screen.getByLabelText("Amount (₦)"), "25,000.50")
  await user.selectOptions(screen.getByLabelText("Priority"), "3")
}

/** The activate button once onboarding has loaded (locked and unlocked are different elements). */
async function activateButton() {
  await waitFor(() => expect(screen.getByRole("button", { name: "Activate Split Rule" })).not.toHaveAttribute("aria-disabled"))
  return screen.getByRole("button", { name: "Activate Split Rule" })
}

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

describe("creating a split rule (FR-14 to FR-16)", () => {
  it("validates, shows warnings, then saves and activates in kobo", async () => {
    const fetchMock = api()
    const onClose = vi.fn()
    renderRoute("/split-rules", <RuleFormModal open onClose={onClose} />)
    const user = userEvent.setup()

    expect(await screen.findByRole("heading", { name: "Create Split Rule" })).toBeInTheDocument()
    expect(screen.getByText("Configure automatic distribution of incoming funds according to your rules.")).toBeInTheDocument()
    expect(await screen.findByText(/add up to 115% of your salary/)).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: /Move to Wallet/ })).toBeChecked()
    await user.click(await activateButton())
    expect(await screen.findByText("Give your rule a name")).toBeInTheDocument()
    expect(screen.getByText("Choose a wallet")).toBeInTheDocument()
    expect(callsTo(fetchMock, "POST", "/split-rules")).toHaveLength(0)

    await fillFixedRule(user)
    await user.click(screen.getByRole("button", { name: "Activate Split Rule" }))
    // A review comes first, and nothing is saved until it's confirmed.
    const review = await screen.findByRole("region", { name: "Review your rule" })
    expect(review).toHaveTextContent("Trip savings")
    expect(review).toHaveTextContent("Dec Trip Fund (wallet)")
    expect(review).toHaveTextContent("₦25,000.50")
    expect(review).toHaveTextContent("Priority31 runs first.")
    expect(callsTo(fetchMock, "POST", "/split-rules")).toHaveLength(0)
    await user.click(screen.getByRole("button", { name: "Back" }))
    expect(screen.getByLabelText("Rule Name *")).toHaveValue("Trip savings")
    await user.click(screen.getByRole("button", { name: "Activate Split Rule" }))
    await user.click(await screen.findByRole("button", { name: "Confirm and Activate" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodyOf(callsTo(fetchMock, "POST", "/split-rules")[0])).toEqual({
      name: "Trip savings",
      destination_type: "wallet",
      destination_id: "w1",
      method: "fixed",
      value: 2_500_050,
      priority: 3,
    })
    // "Confirm and Activate" on the review is the confirmation.
    expect(bodyOf(callsTo(fetchMock, "POST", "/split-rules/new/activate")[0])).toEqual({ confirm: true })
  })

  it("sends percentages as basis points and estimates from the monthly salary", async () => {
    const fetchMock = api({ "GET /split-rules/summary": ok(makeRulesOverview({ monthly_salary_minor: 100_000_000 })) })
    renderRoute("/split-rules", <RuleFormModal open onClose={vi.fn()} />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("Rule Name *"), "Savings")
    await screen.findByRole("option", { name: /^Dec Trip Fund/ })
    await user.selectOptions(screen.getByLabelText("Select Wallet *"), "w1")
    await user.click(screen.getByRole("radio", { name: "Percentage (%)" }))
    await user.type(screen.getByLabelText("Percentage of salary (%)"), "12.5")
    expect(
      screen.getByText("About ₦125,000 from your ₦1,000,000 monthly salary. Splits use the salary that arrives."),
    ).toBeInTheDocument()

    await user.click(await activateButton())
    expect(await screen.findByRole("region", { name: "Review your rule" })).toHaveTextContent("12.5% of each salary")
    await user.click(screen.getByRole("button", { name: "Confirm and Activate" }))
    await waitFor(() => expect(callsTo(fetchMock, "POST", "/split-rules")).toHaveLength(1))
    expect(bodyOf(callsTo(fetchMock, "POST", "/split-rules")[0])).toMatchObject({ method: "percentage", value: 1250 })
  })

  it("picks a beneficiary when sending to one", async () => {
    api()
    renderRoute("/split-rules", <RuleFormModal open onClose={vi.fn()} />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole("radio", { name: /Send to Beneficiary/ }))
    expect(screen.getByLabelText("Select Beneficiary *")).toBeInTheDocument()
    expect(screen.queryByLabelText("Select Wallet *")).not.toBeInTheDocument()
  })

  it("explains a locked activation but still lets the draft be saved", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /wallets": ok([makeWallet()]),
      "GET /beneficiaries": ok([]),
      "GET /split-rules/summary": ok(makeRulesOverview()),
      "POST /split-rules": ok(makeRuleDetail({ id: "new", status: "draft" }), 201),
    })
    const onClose = vi.fn()
    renderRoute("/split-rules", <RuleFormModal open onClose={onClose} />)
    const user = userEvent.setup()
    await fillFixedRule(user)

    const activate = await screen.findByRole("button", { name: "Activate Split Rule" })
    await waitFor(() => expect(activate).toHaveAttribute("aria-disabled", "true"))
    expect(screen.getByRole("link", { name: "How to unlock" })).toHaveAttribute("href", "/kyc/identity")
    await user.click(screen.getByRole("button", { name: "Save as draft" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(callsTo(fetchMock, "POST", "/split-rules")).toHaveLength(1)
    expect(callsTo(fetchMock, "POST", "/activate")).toHaveLength(0)
  })

  it("offers to reconfigure the rule a destination already has", async () => {
    api()
    const onReconfigure = vi.fn()
    renderRoute("/split-rules", <RuleFormModal open onClose={vi.fn()} onReconfigure={onReconfigure} />)
    const user = userEvent.setup()
    const select = await screen.findByLabelText("Select Wallet *")
    expect(await within(select).findByRole("option", { name: "Rainy Day · Has a rule: Rainy rule" })).toBeInTheDocument()
    await user.selectOptions(select, "w2")
    await user.click(screen.getByRole("button", { name: "Reconfigure that rule" }))
    expect(onReconfigure).toHaveBeenCalledWith("r9")
  })

  it("maps a 409 DESTINATION_HAS_RULE and 422 fields back onto the form", async () => {
    api({
      "POST /split-rules": [
        fail(409, "DESTINATION_HAS_RULE", { details: { rule_id: "r7" } }),
        fail(422, "VALIDATION_ERROR", { fields: { name: "That name is taken" } }),
      ],
    })
    renderRoute("/split-rules", <RuleFormModal open onClose={vi.fn()} />)
    const user = userEvent.setup()
    await fillFixedRule(user)
    await user.click(await activateButton())
    await user.click(await screen.findByRole("button", { name: "Confirm and Activate" }))
    // A save error returns to the fields, next to the field it's about.
    expect(await screen.findByText("This destination already has a split rule.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Reconfigure that rule" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Activate Split Rule" }))
    await user.click(await screen.findByRole("button", { name: "Confirm and Activate" }))
    expect(await screen.findByText("That name is taken")).toBeInTheDocument()
  })

  it("locks a preselected destination", async () => {
    api()
    renderRoute("/split-rules", <RuleFormModal open preselect={{ type: "wallet", id: "w1" }} onClose={vi.fn()} />)
    expect(await screen.findByText(/Dec Trip Fund \(wallet\)/)).toBeInTheDocument()
    expect(screen.queryByLabelText("Select Wallet *")).not.toBeInTheDocument()
  })
})

describe("editing a split rule", () => {
  it("loads the rule, says when changes apply and PATCHes", async () => {
    const fetchMock = api({
      "GET /split-rules/r1": ok(makeRuleDetail()),
      "PATCH /split-rules/r1": ok(makeRuleDetail({ priority: 2 })),
    })
    const onClose = vi.fn()
    renderRoute("/split-rules", <RuleFormModal open ruleId="r1" onClose={onClose} />)
    const user = userEvent.setup()
    expect(await screen.findByRole("heading", { name: "Edit Split Rule" })).toBeInTheDocument()
    expect(await screen.findByLabelText("Percentage of salary (%)")).toHaveValue("12.5")
    expect(screen.getByText("Changes apply from your next split.")).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText("Priority"), "2")
    await user.click(screen.getByRole("button", { name: "Save Changes" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodyOf(callsTo(fetchMock, "PATCH", "/split-rules/r1")[0])).toMatchObject({ priority: 2, method: "percentage", value: 1250 })
    expect(callsTo(fetchMock, "POST", "/activate")).toHaveLength(0)
  })
})
