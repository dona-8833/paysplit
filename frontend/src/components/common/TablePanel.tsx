import { useId, type ReactNode } from "react"
import { cn } from "cn"

import { Pagination } from "@/components/ui/pagination"

type TablePanelProps = {
  title: string
  titleId: string
  /** Search box and filter tabs, shown at the right of the title. */
  tools?: ReactNode
  footer?: ReactNode
  className?: string
  /** Extra classes for the title row, e.g. its right padding, which differs between screens. */
  headerClassName?: string
  children: ReactNode
}

/** Grey card holding a titled table (Figma "Recent activity" / "All Wallet Activity"). */
export function TablePanel({ title, titleId, tools, footer, className, headerClassName, children }: TablePanelProps) {
  return (
    <section
      aria-labelledby={titleId}
      className={cn("flex min-w-0 flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] px-[7px]", className)}
    >
      <div className={cn("flex min-h-[59px] flex-wrap items-center justify-between gap-3 py-2 pr-[10px] pl-4", headerClassName)}>
        <h2 id={titleId} className="text-lg leading-[22px] text-[#171918]">
          {title}
        </h2>
        {tools && <div className="flex flex-wrap items-center gap-3">{tools}</div>}
      </div>
      <div className={cn("overflow-hidden rounded-[20px] border border-[#e4e4e4] bg-[#fff]", !footer && "mb-[7px]")}>
        {children}
      </div>
      {footer}
    </section>
  )
}

type TableSearchProps = { label: string; value: string; onChange: (value: string) => void }

export function TableSearch({ label, value, onChange }: TableSearchProps) {
  const id = useId()
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="flex h-10 w-[146px] items-center gap-2 rounded-[12px] border border-[#e4e4e4] px-[13px] focus-within:border-blue-500">
        <img src="/images/dashboard/search-20.svg" alt="" width={20} height={20} className="block size-5" />
        <input
          id={id}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Search"
          className="w-full min-w-0 bg-transparent text-base leading-5 text-[#171918] outline-none placeholder:text-[#555653] sm:text-sm"
        />
      </div>
    </>
  )
}

type FilterTabsProps<T extends string> = {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}

/** Small toggle group for filtering a table, e.g. All / Wallet / Beneficiary. */
export function FilterTabs<T extends string>({ label, options, value, onChange }: FilterTabsProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex h-10 items-center rounded-[12px] border border-[#e4e4e4] bg-[rgb(228_228_228/27%)] p-px"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-9 rounded-[10px] px-[9px] text-sm leading-5 whitespace-nowrap text-[#171918] transition-colors",
            value === option.value ? "bg-[#fff] shadow-[0_1px_2px_rgb(0_0_0/4%)]" : "hover:bg-[rgb(255_255_255/60%)]",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

type TableFooterProps = {
  shown: number
  total: number
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  /** What the rows are, e.g. "employees". */
  noun?: string
}

export function TableFooter({ shown, total, page, pageCount, onPageChange, noun = "activity entries" }: TableFooterProps) {
  return (
    <div className="flex min-h-[63px] flex-wrap items-center justify-between gap-3 py-3 pr-[10px] pl-[9px]">
      <p className="text-sm leading-5 text-[#555653]">
        Showing {shown} of {total.toLocaleString("en-US")} {noun}
      </p>
      <Pagination page={page} pageCount={pageCount} onPageChange={onPageChange} />
    </div>
  )
}

type TableEmptyProps = { title: string; message: string }

export function TableEmpty({ title, message }: TableEmptyProps) {
  return (
    <div className="flex h-[139px] flex-col items-center justify-center gap-1 border-t border-[#e4e4e4] px-4 text-center text-[#000]">
      <p className="text-lg leading-[22px]">{title}</p>
      <p className="text-sm leading-5">{message}</p>
    </div>
  )
}
