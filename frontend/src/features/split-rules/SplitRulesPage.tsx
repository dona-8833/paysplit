import { useMemo, useState } from "react"
import { Link } from "react-router"

import { ConfirmDialog } from "@/components/common/ConfirmDialog"
import { EmptyState } from "@/components/common/EmptyState"
import { FilterTabs, TableFooter, TablePanel, TableSearch } from "@/components/common/TablePanel"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { useBeneficiaries, useWallets } from "@/features/destinations/hooks"
import { ExpectedSplit } from "@/features/salary-account/components/SalarySchedule"
import { RunNowButton } from "@/features/splits/components/RunNowButton"
import { useRowSelection } from "@/hooks/useRowSelection"
import { useTableParams } from "@/hooks/useTableParams"
import { isActionRestricted, isApiError } from "@/lib/api-client"
import { PAGE_SIZE, paginate } from "@/lib/pagination"
import { toast } from "@/lib/toast"

import { AllocationSummary } from "./components/AllocationSummary"
import { RuleFormModal, type RulePreselect } from "./components/RuleFormModal"
import { RulesTable } from "./components/RulesTable"
import { destinationText, planAllocation } from "./format"
import { useDeleteRule, usePauseRule, useResumeRule, useRulesSummary, useSplitRules } from "./hooks"
import { RULE_FILTERS, type Notice, type RuleSummary } from "./types"

/** "?create=wallet:<id>" opens the form with that destination chosen; "?create=new" with none. */
function parsePreselect(value: string | null): RulePreselect | undefined {
  const [type, ...rest] = value?.split(":") ?? []
  const id = rest.join(":")
  return (type === "wallet" || type === "beneficiary") && id ? { type, id } : undefined
}

export function SummaryWarnings({ warnings }: { warnings: Notice[] }) {
  if (warnings.length === 0) return null
  return (
    <ul aria-label="Rule warnings" className="flex flex-col gap-1 rounded-[16px] bg-[#fff6e5] px-4 py-3 text-sm leading-5 text-[#8a5a12]">
      {warnings.map((warning) => (
        <li key={warning.code + warning.message}>{warning.message}</li>
      ))}
    </ul>
  )
}

function showError(error: unknown) {
  // Restrictions are already explained by the app-wide listener.
  if (isActionRestricted(error)) return
  toast({ tone: "error", message: isApiError(error) ? error.message : "Something went wrong. Please try again." })
}

/** Split rules (FR-17): how the salary is divided, the rules that divide it, and Run Now. */
export function SplitRulesPage() {
  const table = useTableParams(RULE_FILTERS.map((filter) => filter.value), "all")
  const { query, filter } = table
  const rules = useSplitRules(filter)
  const active = useSplitRules("active")
  const summary = useRulesSummary()
  const wallets = useWallets()
  const beneficiaries = useBeneficiaries()
  const selection = useRowSelection()
  const pause = usePauseRule()
  const resume = useResumeRule()
  const remove = useDeleteRule()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<RuleSummary | null>(null)
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())

  const createParam = table.params.get("create")
  const preselect = parsePreselect(createParam)
  // "Create split rule" for a destination that already has one reconfigures that rule (FR-09/12).
  const destinationList = preselect?.type === "beneficiary" ? beneficiaries : wallets
  const destinationsReady = !preselect || destinationList.isSuccess || destinationList.isError
  const existingRuleId = preselect
    ? ((destinationList.data ?? []).find((entry) => entry.id === preselect.id)?.linked_rule?.id ?? null)
    : null
  const editParam = table.params.get("edit") ?? existingRuleId
  const openRuleId = editingId ?? editParam
  const creating = createParam !== null && !existingRuleId && destinationsReady && !openRuleId

  // A planning estimate against the monthly baseline from setup (the last salary without one). Real
  // splits take percentages of the salary that actually arrives.
  const salaryMinor = summary.data?.monthly_salary_minor ?? summary.data?.last_salary_minor ?? null
  const plan = useMemo(() => planAllocation(active.data ?? [], salaryMinor ?? 0), [active.data, salaryMinor])
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (rules.data ?? []).filter(
      (rule) => !needle || `${rule.name} ${destinationText(rule.destination)}`.toLowerCase().includes(needle),
    )
  }, [rules.data, query])
  const { page, pageCount, rows } = paginate(filtered, table.page, PAGE_SIZE)
  const noRulesAtAll = rules.isSuccess && filter === "all" && (rules.data?.length ?? 0) === 0

  async function act(rule: RuleSummary, action: (id: string) => Promise<unknown>) {
    setBusy((current) => new Set(current).add(rule.id))
    try {
      await action(rule.id)
    } catch (error) {
      showError(error)
    } finally {
      setBusy((current) => {
        const next = new Set(current)
        next.delete(rule.id)
        return next
      })
    }
  }

  const openCreate = () => table.update({ create: "new", edit: null }, { push: true })
  const closeForm = () => {
    setEditingId(null)
    table.update({ create: null, edit: null })
  }

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader
        title="Split Rules"
        description={<ExpectedSplit />}
        breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Split Rules" }]}
        actions={
          <div className="flex flex-wrap items-start gap-3">
            <RunNowButton />
            <button
              type="button"
              onClick={openCreate}
              className="flex h-[60px] items-center gap-2 rounded-[12px] bg-blue-500 px-4 text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
            >
              <img src="/images/dashboard/plus.svg" alt="" width={16} height={16} className="block size-4" />
              Add New Rule
            </button>
            <Link
              to="/splits"
              className="flex h-[60px] items-center rounded-[12px] px-4 text-sm leading-5 text-blue-500 transition-colors hover:bg-[#eaf6ff] md:order-first max-md:h-auto max-md:w-full max-md:px-0"
            >
              Split history
            </Link>
          </div>
        }
      />

      <div className="flex flex-col gap-4 px-2 md:px-5">
        <SummaryWarnings warnings={summary.data?.warnings ?? []} />
        <div className="flex flex-col gap-[17px] rounded-[32px] border border-[#e4e4e4] bg-[#fff] p-2 md:p-[15px]">
          <AllocationSummary salaryMinor={salaryMinor} plan={plan} />

          <TablePanel
            title="All Salary Rules"
            titleId="rules-title"
            tools={
              <>
                <TableSearch label="Search rules" value={query} onChange={table.setQuery} />
                <FilterTabs label="Filter by status" options={RULE_FILTERS} value={filter} onChange={table.setFilter} />
              </>
            }
            footer={
              rules.isSuccess && !noRulesAtAll ? (
                <TableFooter shown={rows.length} total={filtered.length} page={page} pageCount={pageCount} onPageChange={table.setPage} />
              ) : undefined
            }
          >
            {rules.isPending ? (
              <p role="status" className="p-4 text-sm text-ink-600">
                Loading rules…
              </p>
            ) : rules.isError ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 p-4 text-sm text-ink-700">
                We couldn&apos;t load your rules.
                <Button type="button" variant="light-outline" onClick={() => rules.refetch()}>
                  Try again
                </Button>
              </div>
            ) : noRulesAtAll ? (
              <EmptyState
                className="p-6"
                message="No split rules yet"
                description="A rule moves part of each salary to a wallet or a beneficiary, in the order you choose."
              >
                <Button type="button" variant="brand" size="lg" className="mt-3" onClick={openCreate}>
                  Create rule
                </Button>
              </EmptyState>
            ) : (
              <RulesTable
                labelledBy="rules-title"
                rows={rows}
                total={filtered.length}
                selection={selection}
                busy={busy}
                onPause={(rule) => act(rule, pause.mutateAsync)}
                onResume={(rule) => act(rule, resume.mutateAsync)}
                onEdit={(rule) => setEditingId(rule.id)}
                onDelete={setDeleting}
                emptyTitle="No matching rules"
                emptyMessage="Try another search or filter, or add a rule."
              />
            )}
          </TablePanel>
        </div>
      </div>

      <RuleFormModal
        key={`create-${createParam ?? "closed"}`}
        open={creating}
        preselect={preselect}
        onClose={closeForm}
        onReconfigure={(id) => table.update({ create: null, edit: id })}
      />
      <RuleFormModal
        key={`edit-${openRuleId ?? "none"}`}
        open={openRuleId !== null}
        ruleId={openRuleId}
        onClose={closeForm}
        onReconfigure={(id) => {
          setEditingId(null)
          table.update({ create: null, edit: id })
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name}?`}
        description="This rule stops moving money from your next split. Past splits and transactions are kept."
        confirmLabel="Delete"
        onConfirm={() => deleting && act(deleting, remove.mutateAsync)}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
