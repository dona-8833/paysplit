import { useMemo, useState } from "react"
import { useSearchParams } from "react-router"

import { EmptyState } from "@/components/common/EmptyState"
import { FilterTabs, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { Button } from "@/components/ui/button"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { useRowSelection } from "@/hooks/useRowSelection"
import { useTableParams } from "@/hooks/useTableParams"
import { useSalarySchedule } from "@/features/salary-account/hooks"
import { TransactionHistoryPanel, type HistoryScope } from "@/features/transactions/components/TransactionHistoryPanel"
import { PAGE_SIZE, paginate } from "@/lib/pagination"
import { BeneficiaryFormModal } from "./components/BeneficiaryFormModal"
import { BeneficiaryTable } from "./components/BeneficiaryTable"
import { DestinationsFrame } from "./components/DestinationsFrame"
import { EditBeneficiaryModal } from "./components/EditBeneficiaryModal"
import { RemoveBeneficiaryModal } from "./components/RemoveBeneficiaryModal"
import { WalletCard } from "./components/WalletCard"
import { WalletFormModal } from "./components/WalletFormModal"
import { useBeneficiaries, useWallets } from "./hooks"
import { categoryLabel, type BeneficiarySummary } from "./types"

type Tab = "wallets" | "beneficiaries"

const TABS: { value: Tab; label: string }[] = [
  { value: "wallets", label: "Wallet" },
  { value: "beneficiaries", label: "Beneficiary" },
]

type RuleFilter = "all" | "active" | "paused"

/** Active: a running split rule pays this beneficiary. Paused: its rule is paused. */
const RULE_FILTERS: { value: RuleFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
]

const WALLET_SCOPES: HistoryScope[] = [
  { value: "all", label: "All", types: ["wallet_allocation", "wallet_to_salary"] },
  { value: "in", label: "Money in", types: ["wallet_allocation"] },
  { value: "out", label: "Money out", types: ["wallet_to_salary"] },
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

function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-[22px] bg-[#f9f9f9] p-8 text-center text-sm text-ink-700">
      We couldn&apos;t load your {what}.
      <Button type="button" variant="light-outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

/** Wallets and beneficiaries the salary is split into ("Destinations"). */
export function DestinationsPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get("tab") === "beneficiaries" ? "beneficiaries" : "wallets"
  const [creating, setCreating] = useState(false)

  return (
    <DestinationsFrame>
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
      {tab === "wallets" ? <WalletsTab /> : <BeneficiariesTab />}
      <WalletFormModal open={creating && tab === "wallets"} onClose={() => setCreating(false)} />
      <BeneficiaryFormModal open={creating && tab === "beneficiaries"} onClose={() => setCreating(false)} />
    </DestinationsFrame>
  )
}

function WalletsTab() {
  const wallets = useWallets()

  if (wallets.isPending) return <p role="status" className="p-8 text-center text-sm text-ink-600">Loading wallets…</p>
  if (wallets.isError) return <LoadError what="wallets" onRetry={() => void wallets.refetch()} />

  return (
    <>
      {wallets.data.length > 0 ? (
        <ul aria-label="Wallets" className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {wallets.data.map((wallet) => (
            <li key={wallet.id} className="min-w-0">
              <WalletCard wallet={wallet} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          className="h-[200px] items-center justify-center rounded-[22px] bg-[#f9f9f9] text-center"
          message="No Wallets created"
          description="Create a wallet to save part of every salary."
        />
      )}
      <TransactionHistoryPanel
        title="All Wallet Activity"
        className="mt-5"
        filters={{}}
        scopes={WALLET_SCOPES}
        perspective="wallet"
        emptyMessage="Splits into your wallets and moves back to salary will appear here."
      />
    </>
  )
}

function BeneficiariesTab() {
  const beneficiaries = useBeneficiaries()
  const table = useTableParams(RULE_FILTERS.map((filter) => filter.value), "all")
  const nextSplit = useSalarySchedule().data?.next_expected_split_date ?? null
  const selection = useRowSelection()
  const [editing, setEditing] = useState<string | null>(null)
  const [removing, setRemoving] = useState<BeneficiarySummary | null>(null)
  const { query, filter } = table

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (beneficiaries.data ?? []).filter(
      (person) =>
        (filter === "all" || person.linked_rule?.status === filter) &&
        (!needle ||
          `${person.name} ${person.bank_name} ${categoryLabel(person.category, "beneficiary")}`.toLowerCase().includes(needle)),
    )
  }, [beneficiaries.data, query, filter])
  const { page, pageCount, rows } = paginate(filtered, table.page, PAGE_SIZE)

  if (beneficiaries.isPending) return <p role="status" className="p-8 text-center text-sm text-ink-600">Loading beneficiaries…</p>
  if (beneficiaries.isError) return <LoadError what="beneficiaries" onRetry={() => void beneficiaries.refetch()} />
  if (beneficiaries.data.length === 0) {
    return (
      <EmptyState
        className="h-[200px] items-center justify-center rounded-[22px] bg-[#f9f9f9] text-center"
        message="No Beneficiaries saved"
        description="Add the people and accounts you pay every month."
      />
    )
  }

  return (
    <>
      <TablePanel
        title="All Beneficiary"
        titleId="beneficiaries-title"
        tools={
          <>
            <TableSearch label="Search beneficiaries" value={query} onChange={table.setQuery} />
            <FilterTabs label="Filter by split rule" options={RULE_FILTERS} value={filter} onChange={table.setFilter} />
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
          nextSplit={nextSplit}
          selection={selection}
          onEdit={(person) => setEditing(person.id)}
          onRemove={setRemoving}
        />
      </TablePanel>
      <EditBeneficiaryModal id={editing} onClose={() => setEditing(null)} />
      <RemoveBeneficiaryModal beneficiary={removing} onClose={() => setRemoving(null)} />
    </>
  )
}
