import { useMemo } from "react"

import { FilterTabs, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { PageHeader } from "@/components/layout/AppShell"
import { useRowSelection } from "@/hooks/useRowSelection"
import { useTableParams } from "@/hooks/useTableParams"
import { paginate } from "@/lib/pagination"
import { TransactionDetails } from "./components/TransactionDetails"
import { TransactionTable } from "./components/TransactionTable"
import { PAGE_SIZE, TRANSACTIONS } from "./data"
import { searchTransactions } from "./search"
import { exportStatement } from "./receipt"

type Filter = "all" | "wallet" | "beneficiary"

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "wallet", label: "Wallet" },
  { value: "beneficiary", label: "Beneficiary" },
]

/** Full split ledger with search, type filter, pagination and per-entry receipts. */
export function TransactionsPage() {
  const table = useTableParams(FILTERS.map((filter) => filter.value), "all")
  const selection = useRowSelection()
  const { query, filter } = table

  const filtered = useMemo(
    () => searchTransactions(TRANSACTIONS, query).filter((tx) => filter === "all" || tx.kind === filter),
    [query, filter],
  )
  const { page, pageCount, rows } = paginate(filtered, table.page, PAGE_SIZE)
  const selected = TRANSACTIONS.find((tx) => tx.id === table.params.get("tx")) ?? null
  const { checked } = selection

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title="Transactions"
        breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Transactions" }]}
        actions={
          <button
            type="button"
            onClick={() =>
              exportStatement(
                "paysplit-statement.csv",
                checked.size > 0 ? TRANSACTIONS.filter((tx) => checked.has(tx.id)) : filtered,
              )
            }
            className="flex h-[60px] items-center gap-2 rounded-[12px] bg-blue-500 px-4 text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
          >
            <img src="/images/dashboard/export.svg" alt="" width={16} height={16} className="block size-4" />
            {checked.size > 0 ? `Export ${checked.size} Selected (CSV)` : "Export Statement CSV"}
          </button>
        }
      />

      <div className="px-2 md:px-5">
        <div className="rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 md:p-[15px]">
          <TablePanel
            title="Transaction & Splits History"
            titleId="history-title"
            headerClassName="pr-[17px]"
            tools={
              <>
                <TableSearch label="Search transactions" value={query} onChange={table.setQuery} />
                <FilterTabs label="Filter by type" options={FILTERS} value={filter} onChange={table.setFilter} />
              </>
            }
            footer={
              <TableFooter
                shown={rows.length}
                total={filtered.length}
                page={page}
                pageCount={pageCount}
                onPageChange={table.setPage}
              />
            }
          >
            <TransactionTable
              labelledBy="history-title"
              rows={rows}
              total={filtered.length}
              selection={selection}
              onOpen={(tx) => table.update({ tx: tx.id }, { push: true })}
            />
          </TablePanel>
        </div>
      </div>

      <TransactionDetails transaction={selected} onClose={() => table.update({ tx: null })} />
    </div>
  )
}
