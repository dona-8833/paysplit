import { useCallback, useMemo, useState } from "react"
import { useSearchParams } from "react-router"

import { EmptyState } from "@/components/common/EmptyState"
import { TablePanel } from "@/components/common/TablePanel"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { useBeneficiaries, useWallets } from "@/features/destinations/hooks"
import { useTimeZone } from "@/features/onboarding/hooks"
import { isApiError } from "@/lib/api-client"
import { formatDate } from "@/lib/format"

import { filtersToParams } from "../api"
import { StatementModal } from "../components/StatementModal"
import { TransactionFiltersBar } from "../components/TransactionFilters"
import { TransactionTable } from "../components/TransactionTable"
import { useTransactions } from "../hooks"
import { statusPresentation, TYPE_LABELS } from "../labels"
import { filtersFromParams, hasActiveFilters } from "../schemas"
import type { StatementAccount, TransactionFilters } from "../types"

/** "Type: Fee, Refund · Status: Failed · Search: “rent”", naming what the empty result was filtered by. */
function useFilterSummary(filters: TransactionFilters) {
  const wallets = useWallets().data ?? []
  const beneficiaries = useBeneficiaries().data ?? []
  const parts: string[] = []
  if (filters.type.length) parts.push(`Type: ${filters.type.map((type) => TYPE_LABELS[type]).join(", ")}`)
  if (filters.status.length) parts.push(`Status: ${filters.status.map((status) => statusPresentation(status).label).join(", ")}`)
  if (filters.wallet_id) parts.push(`Wallet: ${wallets.find((wallet) => wallet.id === filters.wallet_id)?.name ?? "selected wallet"}`)
  if (filters.beneficiary_id) {
    parts.push(`Beneficiary: ${beneficiaries.find((person) => person.id === filters.beneficiary_id)?.name ?? "selected beneficiary"}`)
  }
  if (filters.from) parts.push(`From ${formatDate(filters.from)}`)
  if (filters.to) parts.push(`To ${formatDate(filters.to)}`)
  if (filters.q && filters.q.length >= 2) parts.push(`Search: “${filters.q}”`)
  return parts.join(" · ")
}

function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  // A cursor from other filters can't continue; reloading starts again from the first page.
  const mismatch = isApiError(error) && error.code === "CURSOR_MISMATCH"
  return (
    <div role="alert" className="flex flex-col items-start gap-2 border-t border-[#e4e4e4] p-5">
      <p className="text-sm text-[#171918]">
        {mismatch ? "Your filters changed while loading more. Reload to start from the newest." : "We couldn't load your transactions."}
      </p>
      <Button type="button" variant="light-outline" onClick={onRetry}>
        {mismatch ? "Reload" : "Try again"}
      </Button>
    </div>
  )
}

/** FR-22: every transaction, filtered from the URL, newest first, with "Load more". */
export function TransactionsPage() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => filtersFromParams(params), [params])
  const query = useTransactions(filters)
  const timeZone = useTimeZone() ?? "Africa/Lagos"
  const [statementOpen, setStatementOpen] = useState(false)
  const summary = useFilterSummary(filters)
  const active = hasActiveFilters(filters)

  const update = useCallback(
    (next: Partial<TransactionFilters>, options?: { replace?: boolean }) => {
      setParams((current) => filtersToParams({ ...filtersFromParams(current), ...next }), { replace: options?.replace })
    },
    [setParams],
  )

  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const statementAccount: StatementAccount = filters.wallet_id ? `wallet:${filters.wallet_id}` : "salary"

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title="Transactions"
        breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Transactions" }]}
        actions={
          <Button type="button" variant="brand" size="xl" className="w-auto" onClick={() => setStatementOpen(true)}>
            <img src="/images/dashboard/export.svg" alt="" width={16} height={16} className="block size-4" />
            Download statement
          </Button>
        }
      />

      <div className="px-2 md:px-5">
        <div className="flex flex-col gap-4 rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 md:p-[15px]">
          <TransactionFiltersBar filters={filters} onChange={update} onClear={() => setParams(new URLSearchParams())} canClear={active} />

          <TablePanel
            title="Transaction history"
            titleId="history-title"
            footer={
              query.hasNextPage ? (
                <div className="flex justify-center py-3">
                  <Button type="button" variant="light-outline" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                    {query.isFetchingNextPage ? "Loading…" : "Load more"}
                  </Button>
                </div>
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
              <LoadError error={query.error} onRetry={() => void query.refetch()} />
            ) : items.length === 0 ? (
              <EmptyState
                className="p-5"
                message={active ? "No transactions match your filters" : "No transactions yet"}
                description={active ? summary : "Salary payments, splits and transfers will appear here."}
              >
                {active && (
                  <button type="button" onClick={() => setParams(new URLSearchParams())} className="mt-2 text-sm text-blue-500 hover:underline">
                    Clear filters
                  </button>
                )}
              </EmptyState>
            ) : (
              <>
                <TransactionTable items={items} labelledBy="history-title" timeZone={timeZone} />
                {query.isError && <LoadError error={query.error} onRetry={() => void query.refetch()} />}
              </>
            )}
          </TablePanel>
          <p aria-live="polite" className="sr-only">
            {query.isSuccess ? `${items.length} transactions shown` : ""}
          </p>
        </div>
      </div>

      <StatementModal open={statementOpen} onClose={() => setStatementOpen(false)} account={statementAccount} />
    </div>
  )
}
