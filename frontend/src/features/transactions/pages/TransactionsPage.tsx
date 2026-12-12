import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router"

import { FilterTabs, TableEmpty, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { useBeneficiaries, useWallets } from "@/features/destinations/hooks"
import { useTimeZone } from "@/features/onboarding/hooks"
import { todayIn } from "@/lib/dates"
import { formatDate } from "@/lib/format"

import { filtersToParams } from "../api"
import { StatementModal } from "../components/StatementModal"
import { TransactionDetailsDrawer } from "../components/TransactionDetailsDrawer"
import { TransactionTable } from "../components/TransactionTable"
import { saveFile } from "../download"
import { HISTORY_TABLE_PAGE_SIZE, useTransactionPage } from "../hooks"
import { statusPresentation, TYPE_LABELS } from "../labels"
import { filtersFromParams, SEARCH_MIN_LENGTH, uuidish } from "../schemas"
import { selectedTransactionsCsv } from "../selection-csv"
import type { StatementAccount, TransactionFilters, TransactionListItem, TransactionType } from "../types"

type Scope = "all" | "wallet" | "beneficiary"

const SCOPES = [
  { value: "all", label: "All" },
  { value: "wallet", label: "Wallet" },
  { value: "beneficiary", label: "Beneficiary" },
] as const satisfies readonly { value: Scope; label: string }[]

const SCOPE_TYPES: Record<Scope, TransactionType[]> = {
  all: [],
  wallet: ["wallet_allocation", "wallet_to_salary"],
  beneficiary: ["beneficiary_transfer", "transfer_reversal"],
}

/** The tab matching the URL's type filter, or null when it was set some other way (e.g. a deep link). */
function scopeOf(types: TransactionType[]): Scope | null {
  const key = [...types].sort().join()
  return (Object.keys(SCOPE_TYPES) as Scope[]).find((scope) => [...SCOPE_TYPES[scope]].sort().join() === key) ?? null
}

/** "Status: Failed · Wallet: Rent", naming filters the tabs and search box don't show. */
function useExtraFilterSummary(filters: TransactionFilters) {
  const wallets = useWallets().data ?? []
  const beneficiaries = useBeneficiaries().data ?? []
  const parts: string[] = []
  if (scopeOf(filters.type) === null) parts.push(`Type: ${filters.type.map((type) => TYPE_LABELS[type]).join(", ")}`)
  if (filters.status.length) parts.push(`Status: ${filters.status.map((status) => statusPresentation(status).label).join(", ")}`)
  if (filters.wallet_id) parts.push(`Wallet: ${wallets.find((wallet) => wallet.id === filters.wallet_id)?.name ?? "selected wallet"}`)
  if (filters.beneficiary_id) {
    parts.push(`Beneficiary: ${beneficiaries.find((person) => person.id === filters.beneficiary_id)?.name ?? "selected beneficiary"}`)
  }
  if (filters.from) parts.push(`From ${formatDate(filters.from)}`)
  if (filters.to) parts.push(`To ${formatDate(filters.to)}`)
  return parts.join(" · ")
}

/** Waits 300 ms after typing stops; a single character is never searched. */
function useDebouncedSearch(current: string | null, onSearch: (q: string | null) => void) {
  const [text, setText] = useState(current ?? "")

  useEffect(() => {
    const q = text.trim()
    if (q.length > 0 && q.length < SEARCH_MIN_LENGTH) return
    if ((q || null) === current) return
    const timer = window.setTimeout(() => onSearch(q || null), 300)
    return () => window.clearTimeout(timer)
  }, [text, current, onSearch])

  return [text, setText] as const
}

/** FR-22 (Figma "Transactions"): history in numbered pages; a row opens its details in a drawer. */
export function TransactionsPage() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => filtersFromParams(params), [params])
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1)
  const openId = params.get("transaction")
  const transactionId = openId && uuidish.test(openId) ? openId : null

  const query = useTransactionPage(filters, page)
  const timeZone = useTimeZone() ?? "Africa/Lagos"
  const [statementOpen, setStatementOpen] = useState(false)
  // Selected rows by id, kept with their data so a selection can span pages.
  const [selected, setSelected] = useState<ReadonlyMap<string, TransactionListItem>>(() => new Map())
  const [clicked, setClicked] = useState<TransactionListItem | undefined>()
  const extraSummary = useExtraFilterSummary(filters)

  /** New filters go back to page 1; the open drawer, if any, stays open. */
  const update = useCallback(
    (next: Partial<TransactionFilters>) => {
      setParams(
        (current) => {
          const result = filtersToParams({ ...filtersFromParams(current), ...next })
          const open = current.get("transaction")
          if (open) result.set("transaction", open)
          return result
        },
        { replace: true },
      )
    },
    [setParams],
  )
  const search = useCallback((q: string | null) => update({ q }), [update])
  const [searchText, setSearchText] = useDebouncedSearch(filters.q, search)

  const goToPage = useCallback(
    (next: number) => {
      setParams((current) => {
        const result = new URLSearchParams(current)
        if (next > 1) result.set("page", String(next))
        else result.delete("page")
        return result
      })
    },
    [setParams],
  )

  function openTransaction(item: TransactionListItem) {
    setClicked(item)
    setParams((current) => {
      const result = new URLSearchParams(current)
      result.set("transaction", item.id)
      return result
    })
  }

  function closeTransaction() {
    setParams(
      (current) => {
        const result = new URLSearchParams(current)
        result.delete("transaction")
        return result
      },
      { replace: true },
    )
  }

  function toggleRows(rows: TransactionListItem[], on: boolean) {
    setSelected((current) => {
      const next = new Map(current)
      rows.forEach((row) => (on ? next.set(row.id, row) : next.delete(row.id)))
      return next
    })
  }

  function exportSelected() {
    const csv = selectedTransactionsCsv([...selected.values()], timeZone)
    saveFile({
      blob: new Blob([csv], { type: "text/csv;charset=utf-8" }),
      filename: `paysplit-transactions-selected-${todayIn(timeZone)}.csv`,
    })
  }

  function clearFilters() {
    setSearchText("")
    setParams(new URLSearchParams(), { replace: true })
  }

  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / HISTORY_TABLE_PAGE_SIZE))
  const scope = scopeOf(filters.type)
  const searching = Boolean(filters.q && filters.q.length >= SEARCH_MIN_LENGTH)
  const filtered = searching || filters.type.length > 0 || Boolean(extraSummary)
  const statementAccount: StatementAccount = filters.wallet_id ? `wallet:${filters.wallet_id}` : "salary"

  // A page past the end (rows gone, or a stale link) falls back to the last page.
  const pastEnd = Boolean(query.data) && page > pageCount
  useEffect(() => {
    if (pastEnd) goToPage(pageCount)
  }, [pastEnd, pageCount, goToPage])

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title="Transactions"
        breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Transactions" }]}
        actions={
          selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => setSelected(new Map())} className="text-sm leading-5 text-blue-500 hover:underline">
                Clear selection
              </button>
              <Button type="button" variant="brand" size="xl" className="w-auto" onClick={exportSelected}>
                <img src="/images/dashboard/export.svg" alt="" width={16} height={16} className="block size-4" />
                Export {selected.size} Selected CSV
              </Button>
            </div>
          ) : (
            <Button type="button" variant="brand" size="xl" className="w-auto" onClick={() => setStatementOpen(true)}>
              <img src="/images/dashboard/export.svg" alt="" width={16} height={16} className="block size-4" />
              Export Statement CSV
            </Button>
          )
        }
      />

      <div className="px-2 md:px-5">
        <div className="flex flex-col gap-3 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 md:p-[15px]">
          {extraSummary && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 text-sm leading-5 text-[#555653]">
              <span>Filtered by {extraSummary}</span>
              <button type="button" onClick={clearFilters} className="text-blue-500 hover:underline">
                Clear filters
              </button>
            </p>
          )}

          <TablePanel
            title="Transaction & Splits History"
            titleId="history-title"
            tools={
              <>
                <TableSearch label="Search transactions" value={searchText} onChange={setSearchText} />
                <FilterTabs label="Show" options={SCOPES} value={scope ?? ("" as Scope)} onChange={(next) => update({ type: SCOPE_TYPES[next] })} />
              </>
            }
            footer={
              items.length > 0 ? (
                <TableFooter shown={items.length} total={total} page={Math.min(page, pageCount)} pageCount={pageCount} onPageChange={goToPage} />
              ) : undefined
            }
          >
            {query.isPending ? (
              <div role="status" aria-label="Loading transactions" className="flex flex-col gap-2 p-4">
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className="h-10 animate-pulse rounded-[8px] bg-[#f2f2f2]" />
                ))}
              </div>
            ) : query.isError && items.length === 0 ? (
              <div role="alert" className="flex flex-col items-start gap-2 p-5">
                <p className="text-sm text-[#171918]">We couldn't load your transactions.</p>
                <Button type="button" variant="light-outline" onClick={() => void query.refetch()}>
                  Try again
                </Button>
              </div>
            ) : items.length === 0 ? (
              <>
                <TableEmpty
                  title={filtered ? "No matching transactions" : "No transactions yet"}
                  message={filtered ? "Try another search or filter." : "Salary payments, splits and transfers will appear here."}
                />
                {filtered && (
                  <div className="flex justify-center pb-5">
                    <button type="button" onClick={clearFilters} className="text-sm text-blue-500 hover:underline">
                      Clear filters
                    </button>
                  </div>
                )}
              </>
            ) : (
              <TransactionTable
                items={items}
                labelledBy="history-title"
                timeZone={timeZone}
                selected={selected}
                onToggle={toggleRows}
                onOpen={openTransaction}
              />
            )}
          </TablePanel>
          <p aria-live="polite" className="sr-only">
            {query.isSuccess ? `Showing ${items.length} of ${total} transactions` : ""}
            {selected.size > 0 ? `. ${selected.size} selected` : ""}
          </p>
        </div>
      </div>

      <TransactionDetailsDrawer
        transactionId={transactionId}
        item={clicked?.id === transactionId ? clicked : items.find((item) => item.id === transactionId)}
        timeZone={timeZone}
        onClose={closeTransaction}
      />
      <StatementModal open={statementOpen} onClose={() => setStatementOpen(false)} account={statementAccount} format="csv" />
    </div>
  )
}
