import { cn } from "cn"
import { Link } from "react-router"

import { LockedAction } from "@/components/common/LockedAction"
import { StatusBadge } from "@/components/common/StatusBadge"
import { TableEmpty } from "@/components/common/TablePanel"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import type { useRowSelection } from "@/hooks/useRowSelection"

import { destinationText, METHOD_LABELS, notRunningText, ruleBadge, ruleValueText } from "../format"
import type { RuleSummary } from "../types"

const COLUMNS =
  "grid grid-cols-[42px_72px_minmax(260px,1.4fr)_minmax(240px,1.2fr)_200px_170px_minmax(150px,auto)] items-center gap-x-2 pr-[22px] pl-[14px]"

const actionClass = "flex size-6 items-center justify-center rounded-[6px] transition-colors hover:bg-[#f2f2f2]"

type RulesTableProps = {
  labelledBy: string
  rows: RuleSummary[]
  total: number
  selection: ReturnType<typeof useRowSelection>
  /** Rule ids with a pause, resume or delete in flight. */
  busy: ReadonlySet<string>
  onPause: (rule: RuleSummary) => void
  onResume: (rule: RuleSummary) => void
  onEdit: (rule: RuleSummary) => void
  onDelete: (rule: RuleSummary) => void
  emptyTitle: string
  emptyMessage: string
}

/** Split rules in execution order: priority, name, destination, amount, status and actions (FR-17). */
export function RulesTable(props: RulesTableProps) {
  const { labelledBy, rows, total, selection, busy, onPause, onResume, onEdit, onDelete } = props
  const ids = rows.map((row) => row.id)
  return (
    <>
      <div role="table" aria-labelledby={labelledBy} aria-rowcount={total + 1} className="relative overflow-x-auto">
        <div className="min-w-[1180px]">
          <div role="row" className={cn(COLUMNS, "h-[45px] text-xs leading-[15px] text-[#555653]")}>
            <span role="columnheader">
              <TableCheckbox
                aria-label="Select all rules on this page"
                checked={selection.allChecked(ids)}
                disabled={rows.length === 0}
                onChange={() => selection.toggleAll(ids)}
              />
            </span>
            <span role="columnheader">Priority</span>
            <span role="columnheader">Rule Name</span>
            <span role="columnheader">Destination</span>
            <span role="columnheader">Method</span>
            <span role="columnheader">Status</span>
            <span role="columnheader" className="text-right">
              Action
            </span>
          </div>

          {rows.map((rule) => {
            const badge = ruleBadge(rule)
            const notRunning = rule.status === "active" ? notRunningText(rule) : null
            const isBusy = busy.has(rule.id)
            return (
              <div
                role="row"
                key={rule.id}
                className={cn(COLUMNS, "min-h-[50px] border-t border-[#e4e4e4] py-2 text-sm leading-5 text-[#171918]")}
              >
                <span role="cell">
                  <TableCheckbox
                    aria-label={`Select ${rule.name}`}
                    checked={selection.checked.has(rule.id)}
                    onChange={() => selection.toggle(rule.id)}
                  />
                </span>
                <span role="cell" className="tabular-nums">
                  {rule.priority}
                </span>
                <span role="cell" className="flex min-w-0 flex-col items-start gap-1">
                  <Link to={`/split-rules/${encodeURIComponent(rule.id)}`} className="max-w-full truncate hover:underline">
                    {rule.name}
                  </Link>
                  {notRunning && <StatusBadge tone="pending" label={notRunning} className="max-w-full truncate" />}
                </span>
                <span role="cell" className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate">{destinationText(rule.destination)}</span>
                  {rule.destination.archived && <StatusBadge tone="neutral" label="Archived" />}
                </span>
                <span role="cell">
                  <span className="font-semibold">{ruleValueText(rule)}</span>
                  <span className="block text-xs leading-4 text-[#727272]">{METHOD_LABELS[rule.method]}</span>
                </span>
                <span role="cell">
                  <StatusBadge tone={badge.tone} label={badge.label} />
                </span>
                <span role="cell" className="flex items-center justify-end gap-[6px]">
                  <Link to={`/split-rules/${encodeURIComponent(rule.id)}`} aria-label={`View ${rule.name}`} className={actionClass}>
                    <img src="/images/dashboard/chevron-right.svg" alt="" width={16} height={16} className="block size-4" />
                  </Link>
                  {rule.status === "paused" && (
                    // Resuming makes the rule move money again, so it needs the activate capability.
                    <LockedAction action="activate_split_rule" display="compact">
                      <button
                        type="button"
                        aria-label={`Resume ${rule.name}`}
                        disabled={isBusy}
                        onClick={() => onResume(rule)}
                        className={cn(actionClass, "bg-[#e9f5fe] hover:bg-[#d9eefd] disabled:opacity-50")}
                      >
                        <img src="/images/split-rules/pause.svg" alt="" width={16} height={16} className="block size-4" />
                      </button>
                    </LockedAction>
                  )}
                  {rule.status === "active" && (
                    <button
                      type="button"
                      aria-label={`Pause ${rule.name}`}
                      title="Pause rule"
                      disabled={isBusy}
                      onClick={() => onPause(rule)}
                      className={cn(actionClass, "disabled:opacity-50")}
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
                    disabled={isBusy}
                    onClick={() => onDelete(rule)}
                    className={cn(actionClass, "hover:bg-[#fbeeec] disabled:opacity-50")}
                  >
                    <img src="/images/destinations/trash.svg" alt="" width={16} height={16} className="block size-4" />
                  </button>
                </span>
              </div>
            )
          })}
        </div>
      </div>
      {rows.length === 0 && <TableEmpty title={props.emptyTitle} message={props.emptyMessage} />}
    </>
  )
}
