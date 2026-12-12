import type { MouseEvent, ReactNode } from "react"
import { cn } from "cn"

import { SectionSkeleton } from "@/features/dashboard/components/SectionState"

import { InlineError } from "./AdminUi"

export type Column<T> = {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  align?: "left" | "right"
  className?: string
}

type DataTableProps<T> = {
  /** Read by screen readers as the table's name; visible when `showCaption`. */
  caption: string
  showCaption?: boolean
  columns: Column<T>[]
  rows: T[] | undefined
  rowKey: (row: T) => string
  /**
   * Opens the row (e.g. its detail page) on a mouse click; clicks on links and buttons inside the row
   * are left alone. Keyboard and screen-reader users use the link the row must also contain.
   */
  onRowClick?: (row: T) => void
  /** A card per row below md, instead of the table. */
  mobileCard?: (row: T) => ReactNode
  isPending: boolean
  isError: boolean
  error?: unknown
  onRetry: () => void
  empty: ReactNode
  minWidth?: number
}

const isInteractive = (target: EventTarget | null) =>
  target instanceof HTMLElement && Boolean(target.closest("a, button, input, select, textarea, [role=button]"))

/** A real table: caption, column headers with scope, loading, error and empty states. */
export function DataTable<T>({
  caption,
  showCaption = false,
  columns,
  rows,
  rowKey,
  onRowClick,
  mobileCard,
  isPending,
  isError,
  error,
  onRetry,
  empty,
  minWidth = 760,
}: DataTableProps<T>) {
  if (isPending) return <SectionSkeleton label={`Loading ${caption.toLowerCase()}`} lines={5} className="p-4" />
  if (isError) {
    return (
      <div className="p-4">
        <InlineError what={caption.toLowerCase()} error={error} onRetry={onRetry} />
      </div>
    )
  }
  if (!rows?.length) return <div className="p-6 text-center">{empty}</div>

  const open = (row: T) => (event: MouseEvent) => {
    if (!onRowClick || isInteractive(event.target)) return
    onRowClick(row)
  }

  return (
    <>
      {mobileCard && (
        <ul aria-label={caption} className="flex flex-col divide-y divide-[#e4e4e4] md:hidden">
          {rows.map((row) => (
            <li key={rowKey(row)} className="p-4">
              {mobileCard(row)}
            </li>
          ))}
        </ul>
      )}
      <div className={cn("relative overflow-x-auto", mobileCard && "max-md:hidden")}>
        <table style={{ minWidth }} className="w-full text-left text-sm leading-5 text-[#171918]">
          <caption className={cn(showCaption ? "px-4 pt-4 pb-2 text-left text-base font-medium" : "sr-only")}>{caption}</caption>
          <thead className="text-xs leading-[15px] text-[#555653]">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn("px-4 py-3 font-normal whitespace-nowrap", column.align === "right" && "text-right", column.className)}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? open(row) : undefined}
                className={cn(
                  "border-t border-[#e4e4e4] align-top",
                  onRowClick && "cursor-pointer hover:bg-[#f8fafc]",
                )}
              >
                {columns.map((column) => (
                  <td key={column.key} className={cn("px-4 py-3", column.align === "right" && "text-right", column.className)}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
