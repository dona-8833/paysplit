import { useMemo, useState } from "react"
import { Navigate, useParams } from "react-router"

import { LockedAction } from "@/components/common/LockedAction"
import { StatCard } from "@/components/common/StatCard"
import { FilterTabs, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { ProgressBar } from "@/components/ui/progress-bar"
import { TransactionDetails } from "@/features/transactions/components/TransactionDetails"
import { TransactionTable } from "@/features/transactions/components/TransactionTable"
import { PAGE_SIZE } from "@/features/transactions/data"
import { searchTransactions } from "@/features/transactions/search"
import { useRowSelection } from "@/hooks/useRowSelection"
import { useTableParams } from "@/hooks/useTableParams"
import { formatNaira } from "@/lib/format"
import { paginate } from "@/lib/pagination"
import { DestinationsFrame, DetailHeader } from "./components/DestinationsFrame"
import { LinkedRuleCard } from "./components/LinkedRuleCard"
import { MoveFundsModal } from "./components/MoveFundsModal"
import { WalletFormModal } from "./components/WalletFormModal"
import { goalPercent, walletBalance, walletHistory, type Wallet } from "./data"
import { useDestinations } from "./store"

type HistoryFilter = "all" | "allocated" | "moved"

const HISTORY_FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "allocated", label: "Allocated" },
  { value: "moved", label: "Moved" },
]

/** One wallet: balances, goal progress, linked split rule and history. */
export function WalletDetailPage() {
  const { walletId } = useParams()
  const { wallets } = useDestinations()
  const wallet = wallets.find((entry) => entry.id === walletId)
  if (!wallet) return <Navigate to="/wallet" replace />
  return <WalletDetail key={wallet.id} wallet={wallet} />
}

function WalletDetail({ wallet }: { wallet: Wallet }) {
  const [editing, setEditing] = useState(false)
  const [moving, setMoving] = useState(false)
  const table = useTableParams(HISTORY_FILTERS.map((filter) => filter.value), "all")
  const selection = useRowSelection()
  const { query, filter } = table
  const percent = goalPercent(wallet)

  const history = useMemo(() => walletHistory(wallet), [wallet])
  const filtered = useMemo(
    () =>
      searchTransactions(history, query).filter(
        (tx) => filter === "all" || (filter === "allocated" ? tx.kind === "salary" : tx.kind !== "salary"),
      ),
    [history, query, filter],
  )
  const { page, pageCount, rows } = paginate(filtered, table.page, PAGE_SIZE)
  const selected = history.find((tx) => tx.id === table.params.get("tx")) ?? null
  const historyLink = (type: HistoryFilter) => `/wallet/${wallet.id}${type === "all" ? "" : `?type=${type}`}`

  return (
    <DestinationsFrame current={wallet.name}>
      <DetailHeader
        title={wallet.name}
        backTo="/wallet"
        actions={
          <>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex h-[37px] items-center gap-2 rounded-[10px] px-1 text-sm leading-5 text-[#121212] transition-colors hover:bg-[#f2f2f2]"
            >
              <img src="/images/destinations/edit.svg" alt="" width={16} height={16} className="block size-4" />
              Edit Wallet
            </button>
            <LockedAction action="move_wallet_to_salary" display="compact">
              <button
                type="button"
                onClick={() => setMoving(true)}
                className="flex h-[37px] items-center gap-2 rounded-[12px] bg-blue-500 px-[14px] text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
              >
                <img src="/images/destinations/move.svg" alt="" width={16} height={16} className="block size-4" />
                Move
              </button>
            </LockedAction>
          </>
        }
      />

      <div className="mt-[18px] grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Available Balance"
          to={historyLink("all")}
          value={formatNaira(walletBalance(wallet))}
          footer="Available in wallet"
        />
        <StatCard
          title="Total Allocated"
          to={historyLink("allocated")}
          value={formatNaira(wallet.totalAllocated)}
          footer="Cumulative salary split"
        />
        <StatCard
          title="Total Moved back"
          to={historyLink("moved")}
          value={formatNaira(wallet.totalMovedBack)}
          footer="Transferred to main salary"
        />
        <StatCard title="Goal Progress Target">
          {percent === null ? (
            <p className="mt-[37px] text-sm leading-5 text-[#555653]">This wallet has no target amount.</p>
          ) : (
            <>
              <div className="mt-[47px] flex items-center justify-between text-xs leading-[15px]">
                <span className="text-[#696969]">Target: {formatNaira(wallet.target ?? 0)}</span>
                <span className="font-bold text-[#000]">{percent}%</span>
              </div>
              <ProgressBar value={percent} label={`${wallet.name} goal progress`} className="mt-[7px]" />
            </>
          )}
        </StatCard>
      </div>

      <h3 className="mt-6 pl-5 text-lg leading-[22px] text-[#171918]">Linked Rule</h3>
      <div className="mt-5">
        <LinkedRuleCard rule={wallet.rule} />
      </div>

      <TablePanel
        title="Wallet Transaction History"
        titleId="wallet-history-title"
        className="mt-4"
        tools={
          <>
            <TableSearch label="Search wallet history" value={query} onChange={table.setQuery} />
            <FilterTabs label="Filter by movement" options={HISTORY_FILTERS} value={filter} onChange={table.setFilter} />
          </>
        }
        footer={
          <TableFooter shown={rows.length} total={filtered.length} page={page} pageCount={pageCount} onPageChange={table.setPage} />
        }
      >
        <TransactionTable
          labelledBy="wallet-history-title"
          rows={rows}
          total={filtered.length}
          selection={selection}
          onOpen={(tx) => table.update({ tx: tx.id }, { push: true })}
        />
      </TablePanel>

      <TransactionDetails transaction={selected} onClose={() => table.update({ tx: null })} />
      <WalletFormModal open={editing} wallet={wallet} onClose={() => setEditing(false)} />
      <MoveFundsModal open={moving} wallet={wallet} onClose={() => setMoving(false)} />
    </DestinationsFrame>
  )
}
