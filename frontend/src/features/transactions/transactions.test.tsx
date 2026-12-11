import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError, clearAccessToken, setAccessToken } from "@/lib/api-client"
import { addMonths, presetRange } from "@/lib/dates"
import { formatDayRange } from "@/lib/format"
import { makeOnboarding } from "@/test/fixtures/onboarding"
import { makeReceipt, makeTransaction, makeTransactionDetail } from "@/test/fixtures/transactions"
import { apiErrorBody, jsonResponse, renderRoute, renderRoutes, serveApi } from "@/test/render"

import { StatementModal } from "./components/StatementModal"
import { fetchFile, filenameFromDisposition, saveFile } from "./download"
import { ReceiptPage } from "./pages/ReceiptPage"
import { TransactionDetailPage } from "./pages/TransactionDetailPage"
import { TransactionsPage } from "./pages/TransactionsPage"

beforeEach(() => setAccessToken("jwt"))

afterEach(() => {
  clearAccessToken()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const ONBOARDING = jsonResponse(200, makeOnboarding({ is_complete: true, next_step: null }))
const EMPTY_LIST = jsonResponse(200, [])

function page(items = [makeTransaction()], nextCursor: string | null = null) {
  return jsonResponse(200, { items, next_cursor: nextCursor })
}

function urls(fetchMock: ReturnType<typeof serveApi>, part: string) {
  return fetchMock.mock.calls.map(([input]) => new URL(String(input))).filter((url) => url.pathname.endsWith(part))
}

describe("history page (FR-22)", () => {
  function renderHistory(entry = "/transactions", list: Response | Response[] = page()) {
    const fetchMock = serveApi({
      "GET /me/onboarding": ONBOARDING,
      "GET /wallets": jsonResponse(200, [{ id: "w1", name: "Rent", category: "rent", archived_at: null, linked_rule: null }]),
      "GET /beneficiaries": EMPTY_LIST,
      "GET /transactions": list,
    })
    return { fetchMock, ...renderRoute("/transactions", <TransactionsPage />, entry) }
  }

  it("sends URL filters to the API, repeating type and status", async () => {
    const { fetchMock } = renderHistory("/transactions?type=fee&type=refund&status=failed&wallet_id=w1&from=2026-12-01&to=2026-12-10&q=rent")
    await screen.findAllByText("Salary from Acme Ltd")
    const params = urls(fetchMock, "/transactions")[0].searchParams
    expect(params.getAll("type")).toEqual(["fee", "refund"])
    expect(params.getAll("status")).toEqual(["failed"])
    expect(params.get("wallet_id")).toBe("w1")
    expect(params.get("from")).toBe("2026-12-01")
    expect(params.get("to")).toBe("2026-12-10")
    expect(params.get("q")).toBe("rent")
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument()
  })

  it("styles amounts by direction; failed, pending and internal never look like income", async () => {
    renderHistory(
      "/transactions",
      page([
        makeTransaction({ id: "a", description: "Salary in" }),
        makeTransaction({ id: "b", description: "Rent out", direction: "out", type: "beneficiary_transfer" }),
        makeTransaction({ id: "c", description: "Move internal", direction: "internal", type: "wallet_allocation" }),
        makeTransaction({ id: "d", description: "Failed in", display_status: "failed", status: "failed" }),
        makeTransaction({ id: "e", description: "Waiting out", direction: "out", display_status: "retrying", is_uncertain: true }),
        makeTransaction({ id: "f", description: "Test pay", is_test: true }),
      ]),
    )
    const table = await screen.findByRole("table", { name: "Transaction history" })
    const row = (text: string) => within(table).getByRole("link", { name: text }).closest("tr")!

    const income = row("Salary in").querySelector(".tabular-nums")!
    expect(income).toHaveTextContent("+₦850,000.00")
    expect(income).toHaveClass("text-[#0f7a2a]")

    expect(row("Rent out").querySelector(".tabular-nums")).toHaveTextContent("−₦850,000.00")

    const internal = row("Move internal").querySelector(".tabular-nums")!
    expect(internal.textContent).toBe("₦850,000.00")
    expect(internal).not.toHaveClass("text-[#0f7a2a]")

    const failed = row("Failed in").querySelector(".tabular-nums")!
    expect(failed).toHaveClass("line-through")
    expect(failed).not.toHaveClass("text-[#0f7a2a]")

    const waiting = row("Waiting out")
    expect(waiting).toHaveTextContent("Retrying")
    expect(waiting).toHaveTextContent("Waiting for the bank. We won't pay twice.")
    expect(waiting).not.toHaveTextContent("Failed")

    expect(within(row("Test pay")).getByText("Test")).toBeInTheDocument()
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Date and time (WAT)",
      "Reference",
      "Description",
      "Type",
      "Category or destination",
      "From",
      "To",
      "Amount",
      "Status",
    ])
  })

  it("loads more with the cursor", async () => {
    const { fetchMock } = renderHistory("/transactions", [page([makeTransaction()], "CUR1"), page([makeTransaction({ id: "t2", description: "Second page" })])])
    await userEvent.click(await screen.findByRole("button", { name: "Load more" }))
    expect((await screen.findAllByText("Second page")).length).toBeGreaterThan(0)
    expect(urls(fetchMock, "/transactions")[1].searchParams.get("cursor")).toBe("CUR1")
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
  })

  it("names the active filters when nothing matches", async () => {
    renderHistory("/transactions?type=fee&status=pending&q=xyz", page([]))
    expect(await screen.findByText("No transactions match your filters")).toBeInTheDocument()
    expect(screen.getByText("Type: Fee · Status: Pending · Search: “xyz”")).toBeInTheDocument()
  })

  it("debounces search by 300 ms and ignores one character", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { fetchMock } = renderHistory()
    await screen.findAllByText("Salary from Acme Ltd")
    const search = screen.getByLabelText("Search")
    expect(search).toHaveAttribute("placeholder", "Search description or reference")

    await user.type(search, "r")
    await vi.advanceTimersByTimeAsync(400)
    expect(screen.getByText("Type at least 2 characters")).toBeInTheDocument()
    expect(urls(fetchMock, "/transactions").some((url) => url.searchParams.has("q"))).toBe(false)

    await user.type(search, "e")
    await vi.advanceTimersByTimeAsync(299)
    expect(urls(fetchMock, "/transactions").some((url) => url.searchParams.has("q"))).toBe(false)
    await vi.advanceTimersByTimeAsync(10)
    await waitFor(() => expect(urls(fetchMock, "/transactions").at(-1)!.searchParams.get("q")).toBe("re"))
  })
})

describe("transaction detail (FR-23)", () => {
  function renderDetail(detail: Response | Response[]) {
    serveApi({ "GET /me/onboarding": ONBOARDING, "GET /transactions/t1": detail })
    return renderRoute("/transactions/:transactionId", <TransactionDetailPage />, "/transactions/t1")
  }

  it("shows fee, total, parties, references, salary sender and timeline in WAT", async () => {
    renderDetail(jsonResponse(200, makeTransactionDetail()))
    expect(await screen.findByText("Your salary arrived.")).toBeInTheDocument()
    const fields = screen.getByRole("heading", { name: "Details" }).closest("section")!
    const value = (label: string) => within(fields).getByText(label).nextElementSibling
    expect(value("Fee")).toHaveTextContent("₦0.00")
    expect(value("Total")).toHaveTextContent("₦850,000.00")
    expect(value("Date and time")).toHaveTextContent("1 Dec 2026, 10:00 am WAT")
    expect(value("Bank reference")).toHaveTextContent("NIP-123456")
    expect(value("Sender")).toHaveTextContent("ACME LTD")
    expect(value("Narration")).toHaveTextContent("DEC SALARY")
    expect(value("To")).toHaveTextContent("••6789")
    expect(within(fields).getByRole("button", { name: "Copy reference" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Timeline (WAT)" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "View receipt" })).toHaveAttribute("href", "/transactions/t1/receipt")
  })

  it("shows split, deleted rule and archived destination; no receipt until successful", async () => {
    renderDetail(
      jsonResponse(
        200,
        makeTransactionDetail({
          type: "beneficiary_transfer",
          direction: "out",
          display_status: "pending",
          status: "pending",
          receipt_available: false,
          status_detail: null,
          salary_payment: null,
          destination: { kind: "beneficiary", id: "b1", label: "Mum", masked_account: "******4321", category: "family", bank_name: "GTBank", archived: true },
          split: { execution_id: "e1", execution_reference: "PS-SPL-1", allocation_id: "a1", rule_id: "r1", rule_name: "Mum's allowance", rule_deleted: true, trigger: "manual" },
        }),
      ),
    )
    expect(await screen.findByText("Receipts are available once a transaction is successful.")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "View receipt" })).not.toBeInTheDocument()
    expect(screen.getByText("Archived")).toBeInTheDocument()
    expect(screen.getByText("Rule deleted")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Mum's allowance" })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "PS-SPL-1" })).toHaveAttribute("href", "/splits/executions/e1")
    expect(screen.getByRole("link", { name: "Mum" })).toHaveAttribute("href", "/wallet/beneficiaries/b1")
  })

  it("never words an uncertain transfer as failed, and polls until it settles", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const uncertain = makeTransactionDetail({
      direction: "out",
      status: "failed",
      display_status: "failed",
      is_uncertain: true,
      receipt_available: false,
      status_detail: null,
    })
    const settled = makeTransactionDetail({ direction: "out", status_detail: { label: "Successful", message: "Sent.", next_step: null } })
    renderDetail([jsonResponse(200, uncertain), jsonResponse(200, settled)])

    const amount = await screen.findByRole("heading", { name: /₦850,000.00/ })
    expect(amount).toHaveTextContent("Retrying")
    expect(amount).not.toHaveTextContent("Failed")
    expect(screen.getAllByText("Waiting for the bank. We won't pay twice.").length).toBeGreaterThan(0)
    expect(screen.queryByText(/didn't go through/)).not.toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(15_000)
    expect(await screen.findByText("Sent.")).toBeInTheDocument()
  })

  it("explains a missing transaction", async () => {
    renderDetail(jsonResponse(404, apiErrorBody("NOT_FOUND", "Transaction not found.")))
    // The same words whether the id never existed or belongs to someone else.
    expect(await screen.findByText("We couldn't find that. It may have been removed, or it isn't on your account.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Back to transactions" })).toHaveAttribute("href", "/transactions")
  })
})

describe("receipt page (FR-23)", () => {
  function renderReceipt(routes: Parameters<typeof serveApi>[0]) {
    const fetchMock = serveApi({ "GET /me/onboarding": ONBOARDING, ...routes })
    return { fetchMock, ...renderRoute("/transactions/:transactionId/receipt", <ReceiptPage />, "/transactions/t2/receipt") }
  }

  it("shows a printable receipt with the test-mode mark, fee and WAT time", async () => {
    const print = vi.fn()
    vi.stubGlobal("print", print)
    renderReceipt({ "GET /transactions/t2/receipt": jsonResponse(200, makeReceipt()) })
    const receipt = (await screen.findByRole("heading", { name: "Transfer receipt" })).closest("article")!
    expect(receipt).toHaveAttribute("data-print-area")
    expect(receipt).toHaveTextContent("TEST MODE")
    expect(receipt).toHaveTextContent("Fee₦0.00")
    expect(receipt).toHaveTextContent("1 Dec 2026, 10:00 am WAT")
    expect(receipt).toHaveTextContent("••4321 · GTBank")
    await userEvent.click(screen.getByRole("button", { name: "Print" }))
    expect(print).toHaveBeenCalled()
    expect(screen.getByRole("button", { name: "Print" }).closest("[data-print-hide]")).not.toBeNull()
  })

  it("explains 409 RECEIPT_NOT_AVAILABLE with a link back", async () => {
    renderReceipt({
      "GET /transactions/t2/receipt": jsonResponse(409, apiErrorBody("RECEIPT_NOT_AVAILABLE", "This transfer is still pending.")),
    })
    expect(await screen.findByText("This receipt isn't available yet.")).toBeInTheDocument()
    expect(screen.getByText("This transfer is still pending.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Back to transaction details" })).toHaveAttribute("href", "/transactions/t2")
  })

  it("shares the PDF where files can be shared, else saves it with a note", async () => {
    const pdf = () => new Response(new Blob(["%PDF"], { type: "application/pdf" }), { headers: { "Content-Disposition": 'attachment; filename="r.pdf"' } })
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() }))
    const { fetchMock } = renderReceipt({ "GET /transactions/t2/receipt": jsonResponse(200, makeReceipt()), "GET /transactions/t2/receipt.pdf": () => pdf() })
    await screen.findByRole("heading", { name: "Transfer receipt" })

    // No file sharing: falls back to a download.
    await userEvent.click(screen.getByRole("button", { name: "Share" }))
    expect(await screen.findByText("Saved. You can share the file from your downloads.")).toBeInTheDocument()
    const pdfCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/receipt.pdf"))!
    expect(new Headers(pdfCall[1]?.headers).get("Authorization")).toBe("Bearer jwt")

    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { canShare: () => true, share }))
    await userEvent.click(screen.getByRole("button", { name: "Share" }))
    expect(await screen.findByText("Receipt shared.")).toBeInTheDocument()
    expect(share.mock.calls[0][0].files[0].name).toBe("r.pdf")
    expect(share.mock.calls[0][0].title).toBe("Transfer receipt")
  })
})

describe("downloads", () => {
  it("reads filenames from Content-Disposition, with a fallback", () => {
    expect(filenameFromDisposition('attachment; filename="statement.pdf"', "x.pdf")).toBe("statement.pdf")
    expect(filenameFromDisposition("attachment; filename*=UTF-8''st%C3%A1tement.csv", "x.csv")).toBe("státement.csv")
    expect(filenameFromDisposition('attachment; filename="../../evil.pdf"', "x.pdf")).toBe(".._.._evil.pdf")
    expect(filenameFromDisposition(null, "x.pdf")).toBe("x.pdf")
  })

  it("turns an error reply into an ApiError", async () => {
    serveApi({ "GET /transactions/statement": jsonResponse(429, apiErrorBody("RATE_LIMITED", "Slow down"), { "Retry-After": "30" }) })
    const error = await fetchFile("/transactions/statement?account=salary", "s.csv").catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ code: "RATE_LIMITED", status: 429, retryAfter: 30 })
  })

  it("saves through a temporary link and revokes the URL", async () => {
    vi.useFakeTimers()
    const revoke = vi.fn()
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:y"), revokeObjectURL: revoke }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
    saveFile({ blob: new Blob(["a"]), filename: "s.csv" })
    expect(click).toHaveBeenCalled()
    expect(document.querySelector("a[download]")).toBeNull()
    vi.runAllTimers()
    expect(revoke).toHaveBeenCalledWith("blob:y")
    click.mockRestore()
  })
})

describe("statement modal (FR-23)", () => {
  function renderModal(statement: Response | (() => Response | Promise<Response>)) {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:z"), revokeObjectURL: vi.fn() }))
    const fetchMock = serveApi({
      "GET /me/onboarding": ONBOARDING,
      "GET /wallets": jsonResponse(200, [{ id: "w1", name: "Rent", category: "rent", archived_at: null, linked_rule: null }]),
      "GET /transactions/statement": typeof statement === "function" ? statement : statement,
    })
    renderRoutes([{ path: "/", element: <StatementModal open onClose={() => {}} account="wallet:w1" /> }], "/")
    return fetchMock
  }

  it("preselects the account, validates a custom range of up to 12 months, and downloads", async () => {
    const fetchMock = renderModal(new Response("a,b", { headers: { "Content-Disposition": 'attachment; filename="s.csv"' } }))
    const dialog = await screen.findByRole("dialog", { name: "Download statement" })
    await waitFor(() => expect(within(dialog).getByLabelText("Account")).toHaveValue("wallet:w1"))
    expect(dialog).toHaveTextContent("West Africa Time (WAT)")

    await userEvent.click(within(dialog).getByText("Custom"))
    await userEvent.clear(within(dialog).getByLabelText("From"))
    await userEvent.type(within(dialog).getByLabelText("From"), "2025-01-01")
    await userEvent.clear(within(dialog).getByLabelText("To"))
    await userEvent.type(within(dialog).getByLabelText("To"), "2026-12-01")
    await userEvent.click(within(dialog).getByRole("button", { name: "Download" }))
    expect(await within(dialog).findByText("A statement can cover up to 12 months")).toBeInTheDocument()
    expect(urls(fetchMock, "/transactions/statement")).toHaveLength(0)

    await userEvent.clear(within(dialog).getByLabelText("From"))
    await userEvent.type(within(dialog).getByLabelText("From"), "2026-06-01")
    await userEvent.click(within(dialog).getByText("CSV"))
    await userEvent.click(within(dialog).getByRole("button", { name: "Download" }))
    expect(await within(dialog).findByText("Statement downloaded.")).toBeInTheDocument()
    const params = urls(fetchMock, "/transactions/statement")[0].searchParams
    expect(Object.fromEntries(params)).toEqual({ account: "wallet:w1", from: "2026-06-01", to: "2026-12-01", format: "csv" })
  })

  it("shows STATEMENT_TOO_LARGE and disables the button while downloading", async () => {
    let release: (response: Response) => void = () => {}
    renderModal(() => new Promise<Response>((resolve) => (release = resolve)))
    const dialog = await screen.findByRole("dialog", { name: "Download statement" })
    await userEvent.click(within(dialog).getByRole("button", { name: "Download" }))
    expect(await within(dialog).findByRole("button", { name: "Downloading…" })).toBeDisabled()
    release(jsonResponse(422, apiErrorBody("STATEMENT_TOO_LARGE", "Too large")))
    expect(await within(dialog).findByText("This statement has too many transactions for one file. Choose a shorter date range.")).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Download" })).toBeEnabled()
  })
})

describe("date helpers", () => {
  it("computes presets as Lagos calendar days", () => {
    expect(presetRange("this_month", "2026-12-11")).toEqual({ from: "2026-12-01", to: "2026-12-11" })
    expect(presetRange("last_month", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" })
    expect(presetRange("last_3_months", "2026-02-10")).toEqual({ from: "2025-12-01", to: "2026-02-10" })
    expect(presetRange("year_to_date", "2026-12-11")).toEqual({ from: "2026-01-01", to: "2026-12-11" })
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28")
    expect(formatDayRange("2026-12-01", "2026-12-31")).toBe("1–31 Dec 2026")
    expect(formatDayRange("2025-12-01", "2026-01-11")).toBe("1 Dec 2025 – 11 Jan 2026")
  })
})
