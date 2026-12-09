import { useMemo, useState } from "react"
import { useNavigate, useSearchParams } from "react-router"

import { FilterTabs, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { TransactionDetails } from "@/features/transactions/components/TransactionDetails"
import { TransactionTable } from "@/features/transactions/components/TransactionTable"
import { PAGE_SIZE } from "@/features/transactions/data"
import { searchTransactions } from "@/features/transactions/search"
import { useRowSelection } from "@/hooks/useRowSelection"
import { useTableParams } from "@/hooks/useTableParams"
import { paginate } from "@/lib/pagination"
import { BeneficiaryFormModal } from "./components/BeneficiaryFormModal"
import { BeneficiaryTable } from "./components/BeneficiaryTable"
import { DestinationsFrame } from "./components/DestinationsFrame"
import { RemoveBeneficiaryModal } from "./components/RemoveBeneficiaryModal"
import { WalletCard } from "./components/WalletCard"
import { WalletFormModal } from "./components/WalletFormModal"
import { WALLET_ACTIVITY, type Beneficiary } from "./data"
import { useDestinations } from "./store"

type Tab = "wallets" | "beneficiaries"

const TABS: { value: Tab; label: string }[] = [
  { value: "wallets", label: "Wallets" },
  { value: "beneficiaries", label: "Beneficiary" },
]

type ActivityFilter = "all" | "in" | "out"

const ACTIVITY_FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "in", label: "Money in" },
  { value: "out", label: "Money out" },
]

type StatusFilter = "all" | "active" | "paused"

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
]

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[37px] items-center gap-2 rounded-[12px] bg-blue-500 px-4 text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
    >
      <img src="/images/dashboard/plus.svg" alt="" width={16} height={16} className="block size-4" />
      {label}
    </button>
  )
}

/** Wallets and beneficiaries the salary is split into ("Destinations"). */
export function DestinationsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get("tab") === "beneficiaries" ? "beneficiaries" : "wallets"
  const [creating, setCreating] = useState(false)

  const toolbar = (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 sm:px-4">
      <SegmentedControl
        label="Destination type"
        hideLabel
        options={TABS}
        value={tab}
        // Switching tabs starts the other list afresh: no search, filter or page carried over.
        onChange={(next) => setParams(next === "wallets" ? {} : { tab: next }, { replace: true })}
      />
      <AddButton label={tab === "wallets" ? "Create Wallet" : "Add beneficiary"} onClick={() => setCreating(true)} />
    </div>
  )

  /** "Create Rule" goes on to a split rule for the destination just saved. */
  const afterSave = (type: "wallet" | "beneficiary", id: string, createRule: boolean) =>
    createRule && navigate(`/split-rules?create=${type}:${id}`)

  return (
    <DestinationsFrame>
      {toolbar}
      {tab === "wallets" ? <WalletsTab /> : <BeneficiariesTab />}
      <WalletFormModal
        open={creating && tab === "wallets"}
        onClose={() => setCreating(false)}
        onSaved={(wallet, createRule) => afterSave("wallet", wallet.id, createRule)}
      />
      <BeneficiaryFormModal
        open={creating && tab === "beneficiaries"}
        onClose={() => setCreating(false)}
        onSaved={(person, createRule) => afterSave("beneficiary", person.id, createRule)}
      />
    </DestinationsFrame>
  )
}

function WalletsTab() {
  const { wallets } = useDestinations()
  const table = useTableParams(ACTIVITY_FILTERS.map((filter) => filter.value), "all")
  const selection = useRowSelection()
  const { query, filter } = table

  const filtered = useMemo(
    () =>
      searchTransactions(WALLET_ACTIVITY, query).filter(
        (tx) => filter === "all" || (filter === "in" ? tx.kind === "salary" : tx.kind !== "salary"),
      ),
    [query, filter],
  )
  const { page, pageCount, rows } = paginate(filtered, table.page, PAGE_SIZE)
  const selected = WALLET_ACTIVITY.find((tx) => tx.id === table.params.get("tx")) ?? null

  return (
    <>
      {wallets.length > 0 ? (
        <ul aria-label="Wallets" className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {wallets.map((wallet) => (
            <li key={wallet.id} className="min-w-0">
              <WalletCard wallet={wallet} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex h-[200px] flex-col items-center justify-center gap-1 rounded-[22px] bg-[#f9f9f9] text-center text-[#000]">
          <p className="text-lg leading-[22px]">No wallet yet</p>
          <p className="text-sm leading-5">Create a wallet to start saving part of every salary.</p>
        </div>
      )}

      <TablePanel
        title="All Wallet Activity"
        titleId="wallet-activity-title"
        className="mt-4"
        tools={
          <>
            <TableSearch label="Search wallet activity" value={query} onChange={table.setQuery} />
            <FilterTabs label="Filter by direction" options={ACTIVITY_FILTERS} value={filter} onChange={table.setFilter} />
          </>
        }
        footer={
          <TableFooter shown={rows.length} total={filtered.length} page={page} pageCount={pageCount} onPageChange={table.setPage} />
        }
      >
        <TransactionTable
          labelledBy="wallet-activity-title"
          rows={rows}
          total={filtered.length}
          selection={selection}
          onOpen={(tx) => table.update({ tx: tx.id }, { push: true })}
        />
      </TablePanel>

      <TransactionDetails transaction={selected} onClose={() => table.update({ tx: null })} />
    </>
  )
}

function BeneficiariesTab() {
  const { beneficiaries } = useDestinations()
  const table = useTableParams(STATUS_FILTERS.map((filter) => filter.value), "all")
  const selection = useRowSelection()
  const [editing, setEditing] = useState<Beneficiary | null>(null)
  const [removing, setRemoving] = useState<Beneficiary | null>(null)
  const { query, filter } = table

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return beneficiaries.filter(
      (person) =>
        (filter === "all" || person.status === filter) &&
        (!needle || `${person.name} ${person.bankName} ${person.category}`.toLowerCase().includes(needle)),
    )
  }, [beneficiaries, query, filter])
  const { page, pageCount, rows } = paginate(filtered, table.page, PAGE_SIZE)

  return (
    <>
      <TablePanel
        title="All Beneficiary"
        titleId="beneficiaries-title"
        tools={
          <>
            <TableSearch label="Search beneficiaries" value={query} onChange={table.setQuery} />
            <FilterTabs label="Filter by status" options={STATUS_FILTERS} value={filter} onChange={table.setFilter} />
          </>
        }
        footer={
          <TableFooter shown={rows.length} total={filtered.length} page={page} pageCount={pageCount} onPageChange={table.setPage} />
        }
      >
        <BeneficiaryTable
          labelledBy="beneficiaries-title"
          rows={rows}
          total={filtered.length}
          selection={selection}
          onEdit={setEditing}
          onRemove={setRemoving}
        />
      </TablePanel>
      <BeneficiaryFormModal open={editing !== null} beneficiary={editing ?? undefined} onClose={() => setEditing(null)} />
      <RemoveBeneficiaryModal beneficiary={removing} onClose={() => setRemoving(null)} />
    </>
  )
}
