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
  await user.type(screen.getByLabelText("Rule name *"), "Trip savings")
  await screen.findByRole("option", { name: /^Dec Trip Fund/ })
  await user.selectOptions(screen.getByLabelText("Wallet *"), "w1")
  await user.type(screen.getByLabelText("Amount (₦) *"), "25,000.50")
  await user.selectOptions(screen.getByLabelText("Priority *"), "3")
  await user.click(screen.getByRole("button", { name: "Review rule" }))
}

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
})

describe("creating a split rule (FR-14 to FR-16)", () => {
  it("validates, shows warnings, reviews and saves a draft in kobo", async () => {
    const fetchMock = api()
    const onClose = vi.fn()
    renderRoute("/split-rules", <RuleFormModal open onClose={onClose} />)
    const user = userEvent.setup()

    expect(await screen.findByText(/add up to 115% of your salary/)).toBeInTheDocument()
    expect(screen.getByText("1 runs first. Equal priorities run in the order they were created.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Review rule" }))
    expect(await screen.findByText("Give your rule a name")).toBeInTheDocument()
    expect(screen.getByText("Choose a wallet")).toBeInTheDocument()

    await fillFixedRule(user)
    expect(await screen.findByRole("heading", { name: "Step 2 of 2: Review your rule" })).toHaveFocus()
    expect(screen.getByText("₦25,000.50 each split")).toBeInTheDocument()
    expect(screen.getByText("Travel")).toBeInTheDocument()
    expect(screen.getByText("A draft doesn't move any money.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Save as draft" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodyOf(callsTo(fetchMock, "POST", "/split-rules")[0])).toEqual({
      name: "Trip savings",
      destination_type: "wallet",
      destination_id: "w1",
      method: "fixed",
      value: 2_500_050,
      priority: 3,
    })
    expect(callsTo(fetchMock, "POST", "/activate")).toHaveLength(0)
  })

  it("sends percentages as basis points and estimates from the last salary", async () => {
    const fetchMock = api()
    renderRoute("/split-rules", <RuleFormModal open onClose={vi.fn()} />)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("Rule name *"), "Savings")
    await screen.findByRole("option", { name: /^Dec Trip Fund/ })
    await user.selectOptions(screen.getByLabelText("Wallet *"), "w1")
    await user.click(screen.getByRole("radio", { name: "Percentage (%)" }))
    expect(screen.getByText("Percentage of your full salary, before other rules run.")).toBeInTheDocument()
    await user.type(screen.getByLabelText("Percentage of salary (%) *"), "12.5")
    await user.click(screen.getByRole("button", { name: "Review rule" }))

    expect(await screen.findByText("About ₦106,250.00 from a ₦850,000.00 salary")).toBeInTheDocument()
    expect(screen.getByText("12.5%")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Save as draft" }))
    await waitFor(() => expect(callsTo(fetchMock, "POST", "/split-rules")).toHaveLength(1))
    expect(bodyOf(callsTo(fetchMock, "POST", "/split-rules")[0])).toMatchObject({ method: "percentage", value: 1250 })
  })

  it("activates only after the explicit confirmation", async () => {
    const fetchMock = api()
    const onClose = vi.fn()
    renderRoute("/split-rules", <RuleFormModal open onClose={onClose} />)
    const user = userEvent.setup()
    await fillFixedRule(user)

    // The locked and unlocked buttons are different elements: query again once onboarding loads.
    await waitFor(() => expect(screen.getByRole("button", { name: "Activate rule" })).not.toHaveAttribute("aria-disabled"))
    await user.click(screen.getByRole("button", { name: "Activate rule" }))
    expect(screen.getByText(/Tick the box to confirm/)).toBeInTheDocument()
    expect(callsTo(fetchMock, "POST", "/split-rules")).toHaveLength(0)

    await user.click(screen.getByRole("checkbox", { name: "I want PaySplit to move my salary by this rule" }))
    await user.click(screen.getByRole("button", { name: "Activate rule" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(callsTo(fetchMock, "POST", "/split-rules")).toHaveLength(1)
    expect(bodyOf(callsTo(fetchMock, "POST", "/split-rules/new/activate")[0])).toEqual({ confirm: true })
  })

  it("explains a locked activation but still lets the draft be saved", async () => {
    api()
    serveApi({
      "GET /me/onboarding": ok(makeOnboarding()),
      "GET /wallets": ok([makeWallet()]),
      "GET /beneficiaries": ok([]),
      "GET /split-rules/summary": ok(makeRulesOverview()),
    })
    renderRoute("/split-rules", <RuleFormModal open onClose={vi.fn()} />)
    const user = userEvent.setup()
    await fillFixedRule(user)

    const activate = await screen.findByRole("button", { name: "Activate rule" })
    await waitFor(() => expect(activate).toHaveAttribute("aria-disabled", "true"))
    expect(screen.getByRole("link", { name: "How to unlock" })).toHaveAttribute("href", "/kyc/identity")
    expect(screen.getByRole("button", { name: "Save as draft" })).toBeEnabled()
  })

  it("offers to reconfigure the rule a destination already has", async () => {
    api()
    const onReconfigure = vi.fn()
    renderRoute("/split-rules", <RuleFormModal open onClose={vi.fn()} onReconfigure={onReconfigure} />)
    const user = userEvent.setup()
    const select = await screen.findByLabelText("Wallet *")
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
    await user.click(await screen.findByRole("button", { name: "Save as draft" }))
    expect(await screen.findByText("This destination already has a split rule.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Reconfigure that rule" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Review rule" }))
    await user.click(await screen.findByRole("button", { name: "Save as draft" }))
    expect(await screen.findByText("That name is taken")).toBeInTheDocument()
  })

  it("locks a preselected destination", async () => {
    api()
    renderRoute("/split-rules", <RuleFormModal open preselect={{ type: "wallet", id: "w1" }} onClose={vi.fn()} />)
    expect(await screen.findByText(/Dec Trip Fund \(wallet\)/)).toBeInTheDocument()
    expect(screen.queryByLabelText("Wallet *")).not.toBeInTheDocument()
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
    expect(await screen.findByLabelText("Percentage of salary (%) *")).toHaveValue("12.5")
    expect(screen.getByText("Changes apply from your next split.")).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText("Priority *"), "2")
    await user.click(screen.getByRole("button", { name: "Review rule" }))
    await user.click(await screen.findByRole("button", { name: "Save changes" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodyOf(callsTo(fetchMock, "PATCH", "/split-rules/r1")[0])).toMatchObject({ priority: 2, method: "percentage", value: 1250 })
  })
})
