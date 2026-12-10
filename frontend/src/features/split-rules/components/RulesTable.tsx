import { cn } from "cn"

import { LockedAction } from "@/components/common/LockedAction"
import { StatusBadge } from "@/components/common/StatusBadge"
import { lockedActionMessage, shortReason } from "@/features/onboarding/copy"
import { useCapability } from "@/features/onboarding/hooks"

import { TableEmpty } from "@/components/common/TablePanel"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import { formatTableDate } from "@/features/transactions/format"
import type { useRowSelection } from "@/hooks/useRowSelection"
import { formatNaira } from "@/lib/format"
import { monthlyAmount, type SplitRule } from "../data"

const COLUMNS =
  "grid grid-cols-[42px_306px_357px_116px_192px_165px_minmax(110px,1fr)] items-center pr-[22px] pl-[14px]"

const actionClass = "flex size-6 items-center justify-center rounded-[6px] transition-colors hover:bg-[#f2f2f2]"

type RulesTableProps = {
  labelledBy: string
  rows: SplitRule[]
  total: number
  /** Monthly salary that percentage rules are taken from. */
  salary: number
  /** "Name (bank)" or "Name (wallet)" for each rule id. */
  destinations: Record<string, string>
  selection: ReturnType<typeof useRowSelection>
  onTogglePaused: (rule: SplitRule) => void
  onEdit: (rule: SplitRule) => void
  onDelete: (rule: SplitRule) => void
}

/** Salary rules with their destination, method, start date and this month's amount. */
export function RulesTable({ labelledBy, rows, total, salary, destinations, selection, onTogglePaused, onEdit, onDelete }: RulesTableProps) {
  const ids = rows.map((row) => row.id)
  // A saved rule only runs once the server allows splits (FR-17); until then say so on each rule.
  const execute = useCapability("execute_split")
  const notRunning = !execute.allowed && !execute.isLoading
  const notRunningDetail = lockedActionMessage("execute_split", {
    reason_code: execute.reasonCode,
    message: execute.message,
    unlock_step: execute.unlockStep,
  })
  return (
    <>
      <div role="table" aria-labelledby={labelledBy} aria-rowcount={total + 1} className="overflow-x-auto">
        <div className="min-w-[1300px]">
          <div role="row" className={cn(COLUMNS, "h-[45px] text-xs leading-[15px] text-[#555653]")}>
            <span role="columnheader">
              <TableCheckbox
                aria-label="Select all rules on this page"
                checked={selection.allChecked(ids)}
                disabled={rows.length === 0}
                onChange={() => selection.toggleAll(ids)}
              />
            </span>
            <span role="columnheader">Rule Name</span>
            <span role="columnheader">Destination</span>
            <span role="columnheader">Method</span>
            <span role="columnheader">Date Created</span>
            <span role="columnheader">Allocated This Month</span>
            <span role="columnheader">Action</span>
          </div>

          {rows.map((rule) => {
            const paused = rule.status === "paused"
            return (
              <div
                role="row"
                key={rule.id}
                className={cn(COLUMNS, "h-[50px] border-t border-[#e4e4e4] text-sm leading-5 text-[#171918]")}
              >
                <span role="cell">
                  <TableCheckbox
                    aria-label={`Select ${rule.name}`}
                    checked={selection.checked.has(rule.id)}
                    onChange={() => selection.toggle(rule.id)}
                  />
                </span>
                <span role="cell" className="flex min-w-0 items-center gap-2 pr-3">
                  <span className="truncate">{rule.name}</span>
                  {paused && (
                    <span className="shrink-0 rounded-full bg-[#f2f2f2] px-[6px] py-0.5 text-xs leading-4 text-[#727272]">
                      Paused
                    </span>
                  )}
                  {!paused && notRunning && (
                    <span title={notRunningDetail} className="min-w-0">
                      <StatusBadge
                        tone="pending"
                        label={`Not running yet: ${shortReason(execute.reasonCode)}`}
                        className="max-w-full truncate"
                      />
                    </span>
                  )}
                </span>
                <span role="cell" className="truncate pr-3">
                  {destinations[rule.id]}
                </span>
                <span role="cell">{rule.method === "percentage" ? `${rule.value}%` : formatNaira(rule.value)}</span>
                <span role="cell" className="tracking-[0.2px]">
                  {formatTableDate(rule.createdAt)}
                </span>
                <span role="cell" className={cn("font-semibold", paused && "text-[#a0a0a0]")}>
                  {paused ? formatNaira(0) : formatNaira(monthlyAmount(rule, salary))}
                </span>
                <span role="cell" className="flex items-center justify-end gap-[6px]">
                  {paused ? (
                    // Resuming activates the rule, which needs the activate_split_rule capability.
                    <LockedAction action="activate_split_rule" display="compact">
                      <button
                        type="button"
                        aria-label={`Resume ${rule.name}`}
                        aria-pressed
                        onClick={() => onTogglePaused(rule)}
                        className={cn(actionClass, "bg-[#e9f5fe] hover:bg-[#d9eefd]")}
                      >
                        <img src="/images/split-rules/pause.svg" alt="" width={16} height={16} className="block size-4" />
                      </button>
                    </LockedAction>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Pause ${rule.name}`}
                      aria-pressed={false}
                      title="Pause rule"
                      onClick={() => onTogglePaused(rule)}
                      className={actionClass}
                    >
                      <img src="/images/split-rules/pause.svg" alt="" width={16} height={16} className="block size-4" />
                    </button>
                  )}
                  <button type="button" aria-label={`Edit ${rule.name}`} onClick={() => onEdit(rule)} className={actionClass}>
                    <img src="/images/destinations/edit-row.svg" alt="" width={16} height={16} className="block size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${rule.name}`}
                    onClick={() => onDelete(rule)}
                    className={cn(actionClass, "hover:bg-[#fbeeec]")}
                  >
                    <img src="/images/destinations/trash.svg" alt="" width={16} height={16} className="block size-4" />
                  </button>
                </span>
              </div>
            )
          })}
        </div>
      </div>
      {rows.length === 0 && <TableEmpty title="No matching rules" message="Try another search or filter, or add a rule." />}
    </>
  )
}
