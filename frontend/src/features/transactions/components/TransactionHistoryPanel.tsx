import { useCallback, useId, useState } from "react"

import { FilterTabs, TableEmpty, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { Button } from "@/components/ui/button"
import { useTimeZone } from "@/features/onboarding/hooks"
import { todayIn } from "@/lib/dates"

import type { Perspective } from "../amount"
import { saveFile } from "../download"
import { HISTORY_TABLE_PAGE_SIZE, useTransactionPage, type HistorySource } from "../hooks"
import { selectedTransactionsCsv } from "../selection-csv"
import { NO_FILTERS, type TransactionFilters, type TransactionListItem, type TransactionType } from "../types"
import { useDebouncedSearch } from "../useDebouncedSearch"
import { TransactionDetailsDrawer } from "./TransactionDetailsDrawer"
import { TransactionTable } from "./TransactionTable"

export type HistoryScope = { value: string; label: string; types: TransactionType[] }

type TransactionHistoryPanelProps = {
  title: string
  /** Filters every view of this panel keeps, e.g. one wallet or beneficiary. */
  filters: Partial<TransactionFilters>
  /** Filter tabs; the first is selected to begin with. None: no tabs. */
  scopes?: HistoryScope[]
  searchable?: boolean
  rowAction?: "open" | "receipt"
  compact?: boolean
  emptyMessage: string
  className?: string
  /** Someone else's history (the admin console); the signed-in customer's by default. */
  source?: HistorySource
  /** Whose side the +/- is from: a wallet's when the panel lists wallet activity, else the salary account's. */
  perspective?: Perspective
}

/**
 * A titled, paged list of transactions with search, filter tabs, row selection (exported as CSV)
 * and the Transaction Details drawer (Figma "All Wallet Activity", "Transfer History").
 */
export function TransactionHistoryPanel({
  title,
  filters: fixed,
  scopes = [],
  searchable = true,
  rowAction = "open",
  compact = false,
  emptyMessage,
  className,
  source,
  perspective: perspectiveProp,
}: TransactionHistoryPanelProps) {
  const perspective: Perspective = perspectiveProp ?? (fixed.wallet_id ? "wallet" : "salary")
  const titleId = useId()
  const timeZone = useTimeZone() ?? "Africa/Lagos"
  const [scope, setScope] = useState(scopes[0]?.value ?? "")
  const [page, setPage] = useState(1)
  const [q, setQ] = useState<string | null>(null)
  const [selected, setSelected] = useState<ReadonlyMap<string, TransactionListItem>>(() => new Map())
  const [open, setOpen] = useState<TransactionListItem | null>(null)

  const search = useCallback((next: string | null) => {
    setQ(next)
    setPage(1)
  }, [])
  const [searchText, setSearchText] = useDebouncedSearch(q, search)

  const types = scopes.find((option) => option.value === scope)?.types
  // Query keys compare by value, so a fresh object each render doesn't refetch.
  const filters: TransactionFilters = { ...NO_FILTERS, ...fixed, ...(types ? { type: types } : {}), q }
  const query = useTransactionPage(filters, page, source)
  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / HISTORY_TABLE_PAGE_SIZE))
  const filtered = Boolean(q) || scope !== (scopes[0]?.value ?? "")

  function toggleRows(rows: TransactionListItem[], on: boolean) {
    setSelected((current) => {
      const next = new Map(current)
      rows.forEach((row) => (on ? next.set(row.id, row) : next.delete(row.id)))
      return next
    })
  }

  function exportSelected() {
    saveFile({
      blob: new Blob([selectedTransactionsCsv([...selected.values()], timeZone)], { type: "text/csv;charset=utf-8" }),
      filename: `paysplit-transactions-selected-${todayIn(timeZone)}.csv`,
    })
  }

  const tools = (
    <>
      {selected.size > 0 && (
        <span className="flex items-center gap-3 text-sm leading-5">
          <button type="button" onClick={exportSelected} className="font-medium text-blue-500 hover:underline">
            Export {selected.size} selected
          </button>
          <button type="button" onClick={() => setSelected(new Map())} className="text-[#555653] hover:underline">
            Clear
          </button>
        </span>
      )}
      {searchable && <TableSearch label={`Search ${title.toLowerCase()}`} value={searchText} onChange={setSearchText} />}
      {scopes.length > 0 && (
        <FilterTabs
          label="Show"
          options={scopes}
          value={scope}
          onChange={(next) => {
            setScope(next)
            setPage(1)
          }}
        />
      )}
    </>
  )

  return (
    <>
      <TablePanel
        title={title}
        titleId={titleId}
        tools={tools}
        className={className}
        footer={
          items.length > 0 ? (
            <TableFooter shown={items.length} total={total} page={Math.min(page, pageCount)} pageCount={pageCount} onPageChange={setPage} />
          ) : undefined
        }
      >
        {query.isPending ? (
          <div role="status" aria-label={`Loading ${title.toLowerCase()}`} className="flex flex-col gap-2 p-4">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="h-10 animate-pulse rounded-[8px] bg-[#f2f2f2]" />
            ))}
          </div>
        ) : query.isError && items.length === 0 ? (
          <div role="alert" className="flex flex-col items-start gap-2 p-5">
            <p className="text-sm text-[#171918]">We couldn&apos;t load this history.</p>
            <Button type="button" variant="light-outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <TableEmpty
            title={filtered ? "No matching activity" : "No activity yet"}
            message={filtered ? "Try another search or filter." : emptyMessage}
          />
        ) : (
          <TransactionTable
            items={items}
            labelledBy={titleId}
            timeZone={timeZone}
            selected={selected}
            onToggle={toggleRows}
            onOpen={setOpen}
            rowAction={rowAction}
            compact={compact}
            perspective={perspective}
          />
        )}
      </TablePanel>
      <TransactionDetailsDrawer
        transactionId={open?.id ?? null}
        item={open ?? undefined}
        timeZone={timeZone}
        onClose={() => setOpen(null)}
        source={source}
        perspective={perspective}
      />
    </>
  )
}
