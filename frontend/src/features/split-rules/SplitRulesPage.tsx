import { useMemo, useState } from "react"

import { ConfirmDialog } from "@/components/common/ConfirmDialog"
import { FilterTabs, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { PageHeader } from "@/components/layout/AppShell"
import { useDestinations } from "@/features/destinations/store"
import { PAGE_SIZE } from "@/features/transactions/data"
import { useRowSelection } from "@/hooks/useRowSelection"
import { useTableParams } from "@/hooks/useTableParams"
import { paginate } from "@/lib/pagination"
import { AllocationSummary } from "./components/AllocationSummary"
import { RuleFormModal, type RuleDraft } from "./components/RuleFormModal"
import { RulesTable } from "./components/RulesTable"
import { useProfile } from "@/lib/profile"
import { summarise, type SplitRule } from "./data"
import { describeDestination } from "./destinations"
import { deleteRule, toggleRulePaused, useSplitRules } from "./store"

type StatusFilter = "all" | "active" | "paused"

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
]

/** "?create=wallet:dec-trip-fund" opens the form with that destination chosen. */
function parseDraft(value: string | null): RuleDraft | undefined {
  const [type, id] = value?.split(":") ?? []
  return (type === "wallet" || type === "beneficiary") && id ? { destinationType: type, destinationId: id } : undefined
}

/** Salary split rules: how the salary is divided, and the rules that divide it. */
export function SplitRulesPage() {
  const rules = useSplitRules()
  const destinations = useDestinations()
  const salary = useProfile().monthlySalary
  const table = useTableParams(STATUS_FILTERS.map((filter) => filter.value), "all")
  const selection = useRowSelection()
  const [editing, setEditing] = useState<SplitRule | null>(null)
  const [deleting, setDeleting] = useState<SplitRule | null>(null)
  const { query, filter } = table
  const createParam = table.params.get("create")
  const creating = createParam !== null

  const described = useMemo(
    () => Object.fromEntries(rules.map((rule) => [rule.id, describeDestination(rule, destinations)])),
    [rules, destinations],
  )
  const summary = useMemo(() => summarise(rules, salary), [rules, salary])
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return [...rules]
      .sort((a, b) => a.priority - b.priority)
      .filter(
        (rule) =>
          (filter === "all" || rule.status === filter) &&
          (!needle || `${rule.name} ${described[rule.id].detail}`.toLowerCase().includes(needle)),
      )
  }, [rules, query, filter, described])
  const { page, pageCount, rows } = paginate(filtered, table.page, PAGE_SIZE)

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title="Split Rules"
        breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Split Rules" }]}
        actions={
          <button
            type="button"
            onClick={() => table.update({ create: "new" }, { push: true })}
            className="flex h-[60px] items-center gap-2 rounded-[12px] bg-blue-500 px-4 text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
          >
            <img src="/images/dashboard/plus.svg" alt="" width={16} height={16} className="block size-4" />
            Add New Rule
          </button>
        }
      />

      <div className="px-2 md:px-5">
        <div className="flex flex-col gap-[17px] rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 md:p-[15px]">
          <AllocationSummary
            salary={salary}
            summary={summary}
            names={Object.fromEntries(Object.entries(described).map(([id, entry]) => [id, entry.name]))}
          />

          <TablePanel
            title="All Salary Rules"
            titleId="rules-title"
            tools={
              <>
                <TableSearch label="Search rules" value={query} onChange={table.setQuery} />
                <FilterTabs label="Filter by status" options={STATUS_FILTERS} value={filter} onChange={table.setFilter} />
              </>
            }
            footer={
              <TableFooter shown={rows.length} total={filtered.length} page={page} pageCount={pageCount} onPageChange={table.setPage} />
            }
          >
            <RulesTable
              labelledBy="rules-title"
              rows={rows}
              total={filtered.length}
              salary={salary}
              destinations={Object.fromEntries(Object.entries(described).map(([id, entry]) => [id, entry.detail]))}
              selection={selection}
              onTogglePaused={(rule) => toggleRulePaused(rule.id)}
              onEdit={setEditing}
              onDelete={setDeleting}
            />
          </TablePanel>
        </div>
      </div>

      <RuleFormModal
        key={createParam ?? "closed"}
        open={creating}
        draft={parseDraft(createParam)}
        onClose={() => table.update({ create: null })}
      />
      <RuleFormModal open={editing !== null} rule={editing ?? undefined} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name}?`}
        description="This rule will stop splitting your salary from the next payday. Past splits stay in your history."
        confirmLabel="Delete"
        onConfirm={() => deleting && deleteRule(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
