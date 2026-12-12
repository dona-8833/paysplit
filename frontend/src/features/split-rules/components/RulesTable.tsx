import { cn } from "cn"
import { Link } from "react-router"

import { LockedAction } from "@/components/common/LockedAction"
import { StatusBadge } from "@/components/common/StatusBadge"
import { TableEmpty } from "@/components/common/TablePanel"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import { useTimeZone } from "@/features/onboarding/hooks"
import { rowDateTime } from "@/features/transactions/rows"
import type { useRowSelection } from "@/hooks/useRowSelection"
import { formatNairaWhole } from "@/lib/format"

import { destinationText, notRunningText, ruleBadge, ruleValueText } from "../format"
import type { RuleSummary } from "../types"

/** Desktop columns. Below md each row stacks: checkbox, name and actions on top, details under the name. */
const COLUMNS =
  "md:grid-cols-[42px_minmax(220px,1.3fr)_minmax(240px,1.5fr)_100px_190px_150px_minmax(96px,auto)] md:items-center md:gap-x-2 md:pr-[22px] md:pl-[14px]"
/** Mobile placement for a detail cell, reset to auto-placement on desktop. */
const DETAIL = "col-span-2 col-start-2 md:col-span-1 md:col-start-auto md:row-start-auto"
const mobileLabel = "text-[#727272] md:hidden"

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

/** Split rules in execution order: name, destination, amount, when created, this month's total (FR-17). */
export function RulesTable(props: RulesTableProps) {
  const { labelledBy, rows, total, selection, busy, onPause, onResume, onEdit, onDelete } = props
  const timeZone = useTimeZone()
  const ids = rows.map((row) => row.id)
  return (
    <>
      <div role="table" aria-labelledby={labelledBy} aria-rowcount={total + 1} className="relative md:overflow-x-auto">
        <div className="md:min-w-[1080px]">
          <div role="row" className={cn(COLUMNS, "hidden h-[45px] text-xs leading-[15px] text-[#555653] md:grid")}>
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
            const badge = ruleBadge(rule)
            const notRunning = rule.status === "active" ? notRunningText(rule) : null
            const isBusy = busy.has(rule.id)
            return (
              <div
                role="row"
                key={rule.id}
                className={cn(
                  COLUMNS,
                  "grid min-h-[50px] grid-cols-[28px_minmax(0,1fr)_auto] gap-x-2 gap-y-1 border-t border-[#e4e4e4] px-3 py-3 text-sm leading-5 text-[#171918] first-of-type:border-t-0 md:py-2 md:first-of-type:border-t",
                )}
              >
                <span role="cell" className="col-start-1 row-start-1 pt-1 md:col-start-auto md:row-start-auto md:pt-0">
                  <TableCheckbox
                    aria-label={`Select ${rule.name}`}
                    checked={selection.checked.has(rule.id)}
                    onChange={() => selection.toggle(rule.id)}
                  />
                </span>
                <span role="cell" className="col-start-2 row-start-1 flex min-w-0 flex-col items-start gap-1 md:col-start-auto md:row-start-auto">
                  <span className="flex max-w-full items-center gap-2 font-medium md:font-normal">
                    <Link to={`/split-rules/${encodeURIComponent(rule.id)}`} className="truncate hover:underline">
                      {rule.name}
                    </Link>
                    {rule.status !== "active" && <StatusBadge tone={badge.tone} label={badge.label} className="shrink-0" />}
                  </span>
                  {notRunning && <StatusBadge tone="pending" label={notRunning} className="max-w-full truncate" />}
                </span>
                <span role="cell" className={cn(DETAIL, "flex min-w-0 flex-wrap items-center gap-2 text-[#555653] md:text-[#171918]")}>
                  <span className="truncate">{destinationText(rule.destination)}</span>
                  {rule.destination.archived && <StatusBadge tone="neutral" label="Archived" />}
                </span>
                <span role="cell" className={cn(DETAIL, "tabular-nums")}>
                  <span className={mobileLabel}>Method: </span>
                  {ruleValueText(rule)}
                </span>
                <span role="cell" className={cn(DETAIL, "whitespace-nowrap")}>
                  <span className={mobileLabel}>Created: </span>
                  {rowDateTime(rule.created_at, timeZone ?? "Africa/Lagos")}
                </span>
                <span role="cell" className={cn(DETAIL, "tabular-nums")}>
                  <span className={mobileLabel}>This month: </span>
                  <span className="font-semibold">{formatNairaWhole(rule.allocated_this_month_minor)}</span>
                </span>
                <span
                  role="cell"
                  className="col-start-3 row-start-1 flex items-start justify-end gap-[6px] md:col-start-auto md:row-start-auto md:items-center"
                >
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
