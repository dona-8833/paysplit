import type { ReactNode } from "react"
import { cn } from "cn"

import { TableEmpty } from "@/components/common/TablePanel"
import { TableCheckbox } from "@/components/ui/table-checkbox"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { useRowSelection } from "@/hooks/useRowSelection"

export type Column<T> = {
  key: string
  header: string
  /** A CSS grid track, e.g. "220px" or "minmax(120px,1fr)". */
  width: string
  align?: "left" | "right"
  cell: (row: T) => ReactNode
}

type AdminTableProps<T> = {
  labelledBy: string
  columns: Column<T>[]
  rows: T[] | undefined
  rowKey: (row: T) => string
  /** Accessible name for a row's checkbox, e.g. the person's name. */
  rowLabel: (row: T) => string
  minWidth: number
  isPending: boolean
  isError: boolean
  onRetry: () => void
  what: string
  empty: { title: string; message: string }
  selectable?: boolean
  rowHeight?: number
}

/** A Figma admin table: header row, bordered rows, optional row checkboxes, loading and error states. */
export function AdminTable<T>({
  labelledBy,
  columns,
  rows,
  rowKey,
  rowLabel,
  minWidth,
  isPending,
  isError,
  onRetry,
  what,
  empty,
  selectable = true,
  rowHeight = 50,
}: AdminTableProps<T>) {
  const selection = useRowSelection()
  const template = [selectable ? "42px" : null, ...columns.map((column) => column.width)].filter(Boolean).join(" ")
  const grid = "grid items-center gap-x-2 pr-[14px] pl-[14px]"
  const ids = (rows ?? []).map(rowKey)

  if (isPending) return <SectionSkeleton label={`Loading ${what}`} lines={5} />
  if (isError) return <SectionError what={what} onRetry={onRetry} />

  return (
    <>
      <div role="table" aria-labelledby={labelledBy} className="overflow-x-auto">
        <div style={{ minWidth }}>
          <div role="row" style={{ gridTemplateColumns: template }} className={cn(grid, "h-[45px] text-xs leading-[15px] text-[#555653]")}>
            {selectable && (
              <span role="columnheader">
                <TableCheckbox
                  aria-label="Select all rows on this page"
                  checked={selection.allChecked(ids)}
                  disabled={ids.length === 0}
                  onChange={() => selection.toggleAll(ids)}
                />
              </span>
            )}
            {columns.map((column) => (
              <span key={column.key} role="columnheader" className={cn(column.align === "right" && "text-right")}>
                {column.header}
              </span>
            ))}
          </div>
          {(rows ?? []).map((row) => {
            const id = rowKey(row)
            return (
              <div
                role="row"
                key={id}
                style={{ gridTemplateColumns: template, minHeight: rowHeight }}
                className={cn(grid, "border-t border-[#e4e4e4] py-2 text-sm leading-5 text-[#171918]")}
              >
                {selectable && (
                  <span role="cell">
                    <TableCheckbox aria-label={`Select ${rowLabel(row)}`} checked={selection.checked.has(id)} onChange={() => selection.toggle(id)} />
                  </span>
                )}
                {columns.map((column) => (
                  <span key={column.key} role="cell" className={cn("min-w-0", column.align === "right" && "flex justify-end text-right")}>
                    {column.cell(row)}
                  </span>
                ))}
              </div>
            )
          })}
        </div>
      </div>
      {rows?.length === 0 && <TableEmpty title={empty.title} message={empty.message} />}
    </>
  )
}
