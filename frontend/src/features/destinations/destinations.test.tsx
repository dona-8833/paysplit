import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { clearAccessToken, setAccessToken } from "@/lib/api-client"
import {
  BANKS,
  makeBeneficiary,
  makeBeneficiaryDetail,
  makeQuote,
  makeWallet,
  makeWalletDetail,
} from "@/test/fixtures/destinations"
import { ALLOWED, makeOnboarding } from "@/test/fixtures/onboarding"
import { makeSchedule } from "@/test/fixtures/salary-account"
import { makeTransaction } from "@/test/fixtures/transactions"
import { apiErrorBody, jsonResponse, renderRoutes, serveApi } from "@/test/render"

import { BeneficiaryDetailPage, REVEAL_MS } from "./BeneficiaryDetailPage"
import { BeneficiaryFormModal } from "./components/BeneficiaryFormModal"
import { MoveFundsModal } from "./components/MoveFundsModal"
import { WalletFormModal } from "./components/WalletFormModal"
import { DestinationsPage } from "./DestinationsPage"
import { WalletDetailPage } from "./WalletDetailPage"

const ok = (body: unknown, status = 200) => jsonResponse(status, body)
const fail = (status: number, code: string, message = "Refused", details: Record<string, unknown> | null = null) =>
  jsonResponse(status, { error: { code, message, fields: null, details } })
const onboarding = ok(makeOnboarding({ capabilities: { move_wallet_to_salary: ALLOWED } }))

const ROUTES = [
  { path: "/wallet", element: <DestinationsPage /> },
  { path: "/wallet/:walletId", element: <WalletDetailPage /> },
  { path: "/wallet/beneficiaries/:beneficiaryId", element: <BeneficiaryDetailPage /> },
]

const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit | undefined)?.body))
const callsTo = (fetchMock: ReturnType<typeof serveApi>, method: string, suffix: string) =>
  fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? "GET") === method && new URL(String(input)).pathname.endsWith(suffix),
  )

beforeEach(() => setAccessToken("jwt"))
afterEach(() => {
  clearAccessToken()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("destinations lists (FR-09, FR-12)", () => {
  it("shows wallets with a progress bar only when they have a target", async () => {
    serveApi({
      "GET /me/onboarding": onboarding,
      "GET /wallets": ok([makeWallet(), makeWallet({ id: "w2", name: "Rainy Day", category: "emergency", target_amount_minor: null, progress_percent: null })]),
    })
    renderRoutes(ROUTES, "/wallet")
    const trip = await screen.findByRole("article", { name: "Dec Trip Fund" })
    expect(within(trip).getByText("₦450,000")).toBeInTheDocument()
    expect(within(trip).getByText("Travel")).toBeInTheDocument()
    expect(within(trip).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "30")
    const rainy = screen.getByRole("article", { name: "Rainy Day" })
    expect(within(rainy).queryByRole("progressbar")).not.toBeInTheDocument()
    expect(within(rainy).getByText("No target amount")).toBeInTheDocument()
  })

  it("shows money into a wallet as a green + in All Wallet Activity", async () => {
    serveApi({
      "GET /me/onboarding": onboarding,
      "GET /wallets": ok([makeWallet()]),
      "GET /transactions": ok({
        items: [
          makeTransaction({ id: "in", reference: "PS-TXN-IN", type: "wallet_allocation", direction: "internal", amount_minor: 100_000_00 }),
          makeTransaction({ id: "out", reference: "PS-TXN-OUT", type: "wallet_to_salary", direction: "internal", amount_minor: 20_000_00 }),
        ],
        next_cursor: null,
        total: 2,
      }),
    })
    renderRoutes(ROUTES, "/wallet")
    // Phone and desktop layouts each show the amount.
    for (const moneyIn of await screen.findAllByText("+₦100,000")) expect(moneyIn).toHaveClass("text-[#0f9d3a]")
    for (const moneyOut of screen.getAllByText("-₦20,000")) expect(moneyOut).toHaveClass("text-[#e5484d]")
  })

  it("shows empty states", async () => {
    serveApi({ "GET /me/onboarding": onboarding, "GET /wallets": ok([]), "GET /beneficiaries": ok([]) })
    const { router } = renderRoutes(ROUTES, "/wallet")
    expect(await screen.findByText("No Wallets created")).toBeInTheDocument()
    await act(() => router.navigate("/wallet?tab=beneficiaries"))
    expect(await screen.findByText("No Beneficiaries saved")).toBeInTheDocument()
  })

  it("lists beneficiaries with masked numbers and flags unverified ones", async () => {
    serveApi({
      "GET /me/onboarding": onboarding,
      "GET /beneficiaries": ok([makeBeneficiary(), makeBeneficiary({ id: "b2", name: "Landlord", verified: false })]),
    })
    renderRoutes(ROUTES, "/wallet?tab=beneficiaries")
    expect(await screen.findAllByText("*****4857")).toHaveLength(2)
    const landlord = screen.getByText("Landlord").closest("[role=row]") as HTMLElement
    expect(within(landlord).getByText("Not verified")).toBeInTheDocument()
    const mum = screen.getByText("Mum").closest("[role=row]") as HTMLElement
    expect(within(mum).queryByText("Not verified")).not.toBeInTheDocument()
  })

  it("shows the next split day for running rules and filters by Active and Paused", async () => {
    const rule = (status: string) => ({ id: `r-${status}`, name: "Rule", method: "percentage" as const, value: 10, priority: 1, status })
    serveApi({
      "GET /me/onboarding": onboarding,
      "GET /me/salary-schedule": ok(makeSchedule({ next_expected_split_date: "2026-12-25" })),
      "GET /beneficiaries": ok([
        makeBeneficiary({ id: "b1", name: "Mum", linked_rule: rule("active") }),
        makeBeneficiary({ id: "b2", name: "Landlord", linked_rule: rule("paused") }),
        makeBeneficiary({ id: "b3", name: "Tutor", linked_rule: null }),
      ]),
    })
    renderRoutes(ROUTES, "/wallet?tab=beneficiaries")
    const user = userEvent.setup()
    const row = (name: string) => screen.getByText(name).closest("[role=row]") as HTMLElement
    await screen.findByText("Mum")
    expect(await within(row("Mum")).findByText("Dec 25th")).toBeInTheDocument()
    expect(within(row("Landlord")).getByText("Paused")).toBeInTheDocument()
    expect(within(row("Tutor")).getByText("No rule")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Active" }))
    expect(screen.getByText("Mum")).toBeInTheDocument()
    expect(screen.queryByText("Landlord")).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Paused" }))
    expect(screen.getByText("Landlord")).toBeInTheDocument()
    expect(screen.queryByText("Mum")).not.toBeInTheDocument()
    expect(screen.queryByText("Tutor")).not.toBeInTheDocument()
  })
})

describe("wallet form (FR-09)", () => {
  it("sends the target in kobo and maps a taken name to the field", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "POST /wallets": [fail(409, "WALLET_NAME_TAKEN"), ok(makeWalletDetail({ id: "w9", name: "School Fees" }), 201)],
    })
    const { router } = renderRoutes([{ path: "/wallet", element: <WalletFormModal open onClose={vi.fn()} /> }], "/wallet")
    const user = userEvent.setup()

    await user.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByText("Give your wallet a name")).toBeInTheDocument()
    expect(screen.getByText("Choose a category", { selector: "p" })).toBeInTheDocument()

    await user.type(screen.getByLabelText("Wallet Name *"), "School Fees")
    await user.selectOptions(screen.getByLabelText("Select Category"), "education")
    const target = screen.getByLabelText("Budget Target Amount (₦)")
    // The target is only a goal: the field says so, and screen readers hear it with the field.
    expect(target).toHaveAccessibleDescription(/doesn't lock money/)
    await user.type(target, "1,500.5")
    await user.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByText("You already have a wallet with this name")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Save and Create Rule" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/split-rules"))
    expect(router.state.location.search).toBe("?create=wallet:w9")
    const posts = callsTo(fetchMock, "POST", "/wallets")
    expect(bodyOf(posts[1])).toEqual({ name: "School Fees", category: "education", target_amount_minor: 150_050, accent_color: "green" })
  })

  it("needs a target unless No Targeted Amount is ticked, and saves the accent colour", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "POST /wallets": ok(makeWalletDetail({ id: "w9" }), 201),
    })
    const onClose = vi.fn()
    renderRoutes([{ path: "/wallet", element: <WalletFormModal open onClose={onClose} /> }], "/wallet")
    const user = userEvent.setup()

    await user.type(screen.getByLabelText("Wallet Name *"), "Trip")
    await user.selectOptions(screen.getByLabelText("Select Category"), "travel")
    await user.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByText("Enter a target amount, or tick No Targeted Amount")).toBeInTheDocument()

    await user.click(screen.getByLabelText("No Targeted Amount"))
    expect(screen.getByLabelText("Budget Target Amount (₦)")).toBeDisabled()
    await user.selectOptions(screen.getByLabelText("Accent Color"), "purple")
    await user.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodyOf(callsTo(fetchMock, "POST", "/wallets")[0])).toEqual({ name: "Trip", category: "travel", accent_color: "purple" })
  })

  it("removes the target when editing with No Targeted Amount", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "PATCH /wallets/w1": ok(makeWalletDetail({ target_amount_minor: null, progress_percent: null })),
    })
    const onClose = vi.fn()
    renderRoutes([{ path: "/", element: <WalletFormModal open wallet={makeWalletDetail()} onClose={onClose} /> }], "/")
    const user = userEvent.setup()
    expect(screen.getByLabelText("Budget Target Amount (₦)")).toHaveValue("1,500,000")
    await user.click(screen.getByLabelText("No Targeted Amount"))
    await user.click(screen.getByRole("button", { name: "Save Changes" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const body = bodyOf(callsTo(fetchMock, "PATCH", "/wallets/w1")[0])
    expect(body).toMatchObject({ target_amount_minor: null })
    // Still on its category's colour: no accent is saved until one is picked.
    expect(body).not.toHaveProperty("accent_color")
  })

  it("saves an optional description, and clears it when emptied", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "POST /wallets": ok(makeWalletDetail({ id: "w9" }), 201),
      "PATCH /wallets/w1": ok(makeWalletDetail({ description: null })),
    })
    const user = userEvent.setup()
    const created = renderRoutes([{ path: "/", element: <WalletFormModal open onClose={vi.fn()} /> }], "/")
    await user.type(screen.getByLabelText("Wallet Name *"), "Trip")
    await user.selectOptions(screen.getByLabelText("Select Category"), "education")
    await user.click(screen.getByLabelText("No Targeted Amount"))
    await user.type(screen.getByLabelText("Description (optional)"), "  Lagos to Accra  ")
    await user.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(callsTo(fetchMock, "POST", "/wallets")).toHaveLength(1))
    expect(bodyOf(callsTo(fetchMock, "POST", "/wallets")[0])).toMatchObject({ description: "Lagos to Accra" })
    created.unmount()

    const onClose = vi.fn()
    renderRoutes([{ path: "/", element: <WalletFormModal open wallet={makeWalletDetail()} onClose={onClose} /> }], "/")
    expect(screen.getByLabelText("Description (optional)")).toHaveValue("Lagos to Accra in December")
    await user.clear(screen.getByLabelText("Description (optional)"))
    await user.click(screen.getByRole("button", { name: "Save Changes" }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodyOf(callsTo(fetchMock, "PATCH", "/wallets/w1")[0])).toMatchObject({ description: null })
  })
})

describe("move to salary account (FR-11)", () => {
  it("checks the amount, confirms from the quote and reuses one key on retry", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "GET /wallets/w1/move-to-salary/quote": (_init, url) => ok(makeQuote(Number(url.searchParams.get("amount_minor")))),
      "POST /wallets/w1/move-to-salary": [
        () => {
          throw new TypeError("network down")
        },
        ok({
          transaction: { id: "t1", reference: "PS-REF-123", status: "successful", amount_minor: 2_500_000, created_at: "2026-12-10T10:00:00Z" },
          wallet_balance_minor: 42_500_000,
          salary_balance_minor: 2_500_000,
        }),
      ],
    })
    renderRoutes([{ path: "/", element: <MoveFundsModal open wallet={makeWalletDetail()} onClose={vi.fn()} /> }], "/")
    const user = userEvent.setup()

    expect(screen.getByRole("heading", { name: "Move to Salary Account" })).toBeInTheDocument()
    await user.type(screen.getByLabelText("Amount (₦)"), "500000")
    await user.click(screen.getByRole("button", { name: "Continue" }))
    expect(await screen.findByText("You can move up to ₦450,000.00")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Max" }))
    expect(screen.getByLabelText("Amount (₦)")).toHaveValue("450,000")
    await user.clear(screen.getByLabelText("Amount (₦)"))
    await user.type(screen.getByLabelText("Amount (₦)"), "25,000")
    await user.click(screen.getByRole("button", { name: "Continue" }))

    expect(await screen.findByText("Step 2 of 3: Confirm")).toBeInTheDocument()
    expect(screen.getByText("Fee").nextSibling).toHaveTextContent("₦0.00")
    expect(screen.getByText(/Salary account ••6789/)).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Move ₦25,000.00" }))
    await user.click(await screen.findByRole("button", { name: "Try again" }))

    expect(await screen.findByText("PS-REF-123")).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("Money moved")
    const posts = callsTo(fetchMock, "POST", "/move-to-salary")
    expect(posts).toHaveLength(2)
    const keys = posts.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"))
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    expect(bodyOf(posts[1])).toEqual({ amount_minor: 2_500_000 })
  })

  it("explains a restriction through the presenter", async () => {
    serveApi({
      "GET /me/onboarding": onboarding,
      "GET /wallets/w1/move-to-salary/quote": ok(makeQuote(100)),
      "POST /wallets/w1/move-to-salary": fail(409, "INSUFFICIENT_FUNDS", "", { available_minor: 50 }),
    })
    renderRoutes([{ path: "/", element: <MoveFundsModal open wallet={makeWalletDetail()} onClose={vi.fn()} /> }], "/")
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("Amount (₦)"), "1")
    await user.click(screen.getByRole("button", { name: "Continue" }))
    await user.click(await screen.findByRole("button", { name: "Move ₦1.00" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Available: ₦0.50")
  })
})

describe("wallet detail (FR-10, FR-13)", () => {
  it("shows a reached target, hides Move when the feature is off, and asks before deleting the rule", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "GET /wallets/w1": ok(
        makeWalletDetail({
          progress_percent: 130,
          pending_minor: 5_000,
          linked_rule: { id: "r1", name: "Trip savings", method: "percentage", value: 20, priority: 1, status: "active" },
          can_move_to_salary: { allowed: false, reason_code: "FEATURE_UNAVAILABLE", message: null },
        }),
      ),
      "GET /transactions": ok({ items: [], next_cursor: null, total: 0 }),
      "DELETE /wallets/w1": [fail(409, "WALLET_HAS_RULE", "Has rule", { rule_id: "r1" }), new Response(null, { status: 204 })],
      "GET /wallets": ok([]),
    })
    const { router } = renderRoutes(ROUTES, "/wallet/w1")
    const user = userEvent.setup()

    expect(await screen.findByText("Target reached · 130%")).toBeInTheDocument()
    expect(screen.getByText("Targets don't lock your money.")).toBeInTheDocument()
    expect(screen.getByText("₦50.00")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Move to salary account" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Reconfigure Rule" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Total Allocated/ })).toHaveAttribute("href", "/transactions?wallet_id=w1&type=wallet_allocation")

    await user.click(screen.getByRole("button", { name: "Remove" }))
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }))
    expect(await screen.findByText("This wallet has a split rule. Delete the rule too?")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Delete rule and remove" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/wallet"))
    const deletes = callsTo(fetchMock, "DELETE", "/wallets/w1").map(([input]) => new URL(String(input)).search)
    expect(deletes).toEqual(["", "?delete_rule=true"])
  })

  it("lists the wallet's transactions with Allocated and Moved tabs, and opens one in the drawer", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "GET /wallets/w1": ok(makeWalletDetail()),
      "GET /transactions": ok({
        items: [makeTransaction({ id: "txn-1", reference: "PS-TXN-1", type: "wallet_allocation", direction: "internal", destination_label: "Trip" })],
        next_cursor: null,
        total: 1,
      }),
      "GET /transactions/txn-1": ok(makeTransaction({ id: "txn-1", reference: "PS-TXN-1", type: "wallet_allocation", direction: "internal" })),
    })
    renderRoutes(ROUTES, "/wallet/w1")
    const user = userEvent.setup()
    await screen.findByRole("table", { name: "Wallet Transaction History" })
    const lists = () =>
      callsTo(fetchMock, "GET", "/transactions")
        .map(([input]) => new URL(String(input)))
        .filter((url) => url.pathname.endsWith("/transactions"))
        .map((url) => url.searchParams)
    expect(lists()[0].get("wallet_id")).toBe("w1")
    expect(lists()[0].getAll("type")).toEqual(["wallet_allocation", "wallet_to_salary"])

    await user.click(screen.getByRole("button", { name: "Moved" }))
    await waitFor(() => expect(lists().at(-1)!.getAll("type")).toEqual(["wallet_to_salary"]))
    await user.click(screen.getByRole("button", { name: "Allocated" }))
    await waitFor(() => expect(lists().at(-1)!.getAll("type")).toEqual(["wallet_allocation"]))

    const table = await screen.findByRole("table", { name: "Wallet Transaction History" })
    await user.click(within(table).getByRole("button", { name: /View details/ }))
    expect(await screen.findByRole("dialog", { name: "Transaction Details" })).toBeInTheDocument()
  })

  it("asks to move the balance before removing a wallet with money", async () => {
    serveApi({
      "GET /me/onboarding": onboarding,
      "GET /wallets/w1": ok(makeWalletDetail()),
      "GET /transactions": ok({ items: [], next_cursor: null, total: 0 }),
      "DELETE /wallets/w1": fail(409, "WALLET_NOT_EMPTY", "Not empty", { available_balance_minor: 45_000_000, pending_minor: 0 }),
    })
    renderRoutes(ROUTES, "/wallet/w1")
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Remove" }))
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }))
    expect(await screen.findByText("Move the balance to your salary account first.")).toBeInTheDocument()
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Move to Salary Account" }))
    expect(await screen.findByText("Step 1 of 3: Amount")).toBeInTheDocument()
  })
})

describe("beneficiary form (FR-12)", () => {
  async function fillAccount(user: ReturnType<typeof userEvent.setup>, number = "0123456789") {
    await screen.findByRole("option", { name: "Zenith Bank PLC" })
    await user.selectOptions(screen.getByLabelText("Bank Name *"), "Zenith Bank PLC")
    await user.type(screen.getByLabelText("Account Number (10 Digits)"), number)
  }

  it("looks the name up once typing stops, saves under the bank's name, and sends the lookup token", async () => {
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "GET /banks": ok(BANKS),
      "POST /beneficiaries/resolve": ok({ account_name: "FUNKE ADEBAYO", lookup_token: "tok-1", expires_at: "2026-12-10T11:00:00Z" }),
      "POST /beneficiaries": ok(makeBeneficiaryDetail({ id: "b7" }), 201),
    })
    const { router } = renderRoutes([{ path: "/", element: <BeneficiaryFormModal open onClose={vi.fn()} /> }], "/")
    const user = userEvent.setup()
    await fillAccount(user)

    expect(await screen.findByText("FUNKE ADEBAYO")).toBeInTheDocument()
    expect(callsTo(fetchMock, "POST", "/resolve")).toHaveLength(1)
    expect(bodyOf(callsTo(fetchMock, "POST", "/resolve")[0])).toEqual({ bank_code: "057", account_number: "0123456789" })

    // The confirmed name is what's saved, so there's no name to type.
    expect(screen.queryByLabelText("Beneficiary Name *")).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText("Select Category"), "family")
    await user.click(screen.getByRole("button", { name: "Save and Create Rule" }))
    await waitFor(() => expect(router.state.location.search).toBe("?create=beneficiary:b7"))
    expect(bodyOf(callsTo(fetchMock, "POST", "/beneficiaries")[0])).toEqual({
      name: "FUNKE ADEBAYO",
      category: "family",
      bank_code: "057",
      account_number: "0123456789",
      narration: null,
      lookup_token: "tok-1",
    })
  })

  it("puts a failed lookup on the account field and lets unsupported banks save as not verified", async () => {
    serveApi({
      "GET /me/onboarding": onboarding,
      "GET /banks": ok(BANKS),
      "POST /beneficiaries/resolve": (init) =>
        bodyOf([null, init]).account_number === "0000000000"
          ? jsonResponse(422, apiErrorBody("ACCOUNT_NOT_FOUND", "Nope"))
          : ok({ account_name: null, lookup_supported: false }),
    })
    renderRoutes([{ path: "/", element: <BeneficiaryFormModal open onClose={vi.fn()} /> }], "/")
    const user = userEvent.setup()
    await fillAccount(user, "0000000000")
    await user.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByText("We couldn't find this account. Check the number and the bank.")).toBeInTheDocument()

    await user.clear(screen.getByLabelText("Account Number (10 Digits)"))
    await user.type(screen.getByLabelText("Account Number (10 Digits)"), "1111111111")
    expect(await screen.findByText(/We can't confirm this name automatically/)).toBeInTheDocument()
  })

  it("offers the existing beneficiary when the account is already saved", async () => {
    serveApi({
      "GET /me/onboarding": onboarding,
      "GET /banks": ok(BANKS),
      "POST /beneficiaries/resolve": ok({ account_name: null, lookup_supported: false }),
      "POST /beneficiaries": fail(409, "BENEFICIARY_EXISTS", "Beneficiary already exists.", { existing_id: "b1" }),
    })
    renderRoutes([{ path: "/", element: <BeneficiaryFormModal open onClose={vi.fn()} /> }], "/")
    const user = userEvent.setup()
    await fillAccount(user)
    await screen.findByText(/We can't confirm this name automatically/)
    await user.type(screen.getByLabelText("Beneficiary Name *"), "Mum")
    await user.selectOptions(screen.getByLabelText("Select Category"), "family")
    await user.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByRole("link", { name: "Open existing beneficiary" })).toHaveAttribute("href", "/wallet/beneficiaries/b1")
  })

  it("warns that a linked rule will pay the new account when editing the number", async () => {
    serveApi({ "GET /me/onboarding": onboarding, "GET /banks": ok(BANKS) })
    const person = makeBeneficiaryDetail({
      linked_rule: { id: "r2", name: "Upkeep", method: "fixed", value: 5_000_000, priority: 1, status: "active" },
    })
    renderRoutes([{ path: "/", element: <BeneficiaryFormModal open beneficiary={person} onClose={vi.fn()} /> }], "/")
    expect(screen.queryByText("Future split transfers will go to the new account.")).not.toBeInTheDocument()
    await userEvent.setup().type(screen.getByLabelText("Account Number (10 Digits)"), "1")
    expect(screen.getByText("Future split transfers will go to the new account.")).toBeInTheDocument()
  })
})

describe("beneficiary detail (FR-13)", () => {
  it("reveals the account number on request, keeps it out of the cache and hides it after 30 s", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = serveApi({
      "GET /me/onboarding": onboarding,
      "GET /beneficiaries/b1": ok(makeBeneficiaryDetail()),
      "GET /transactions": ok({
        items: [makeTransaction({ id: "t5", reference: "PS-T-5", type: "beneficiary_transfer", direction: "out", destination_label: "Mum" })],
        next_cursor: null,
        total: 1,
      }),
      "GET /beneficiaries/b1/account-number": ok({ account_number: "1029384857" }),
    })
    const { queryClient } = renderRoutes(ROUTES, "/wallet/beneficiaries/b1")
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    expect(await screen.findByText("••••••4857")).toBeInTheDocument()
    const transfers = await screen.findByRole("table", { name: "Transfer History" })
    expect(within(transfers).getByRole("button", { name: "Download receipt for PS-T-5" })).toBeEnabled()
    expect(callsTo(fetchMock, "GET", "/transactions").map(([input]) => new URL(String(input)).searchParams.get("beneficiary_id"))).toContain("b1")
    expect(screen.getByRole("button", { name: "Create split rule" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Show account number" }))
    expect(await screen.findByText("1029384857")).toBeInTheDocument()
    expect(callsTo(fetchMock, "GET", "/account-number")).toHaveLength(1)
    expect(JSON.stringify(queryClient.getQueryCache().getAll().map((query) => query.state.data))).not.toContain("1029384857")

    await act(() => vi.advanceTimersByTimeAsync(REVEAL_MS))
    expect(screen.queryByText("1029384857")).not.toBeInTheDocument()
    expect(screen.getByText("••••••4857")).toBeInTheDocument()
  })
})
