import { useId, useState, type ReactNode } from "react"
import { SlidersHorizontal } from "lucide-react"
import { cn } from "cn"

const control =
  "h-10 rounded-[10px] border border-[#d0d5dd] bg-[#fff] px-3 text-sm text-[#171918] outline-none focus:border-blue-500 focus:ring-3 focus:ring-blue-500/20"

/** A compact labelled select for filter rows. "all" (or "") means no filter. */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
}: {
  label: string
  value: string | undefined
  onChange: (value: string) => void
  options: readonly { value: string; label: string }[]
  allLabel?: string | null
}) {
  const id = useId()
  return (
    <div className="flex min-w-[150px] flex-col gap-1 max-md:w-full">
      <label htmlFor={id} className="text-xs font-medium text-[#555653]">
        {label}
      </label>
      <select id={id} value={value ?? (allLabel === null ? options[0]?.value : "all")} onChange={(event) => onChange(event.target.value)} className={control}>
        {allLabel !== null && <option value="all">{allLabel}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function FilterInput({
  label,
  hint,
  className,
  ...props
}: { label: string; hint?: ReactNode; className?: string } & Omit<React.ComponentProps<"input">, "className">) {
  const id = useId()
  const hintId = `${id}-hint`
  return (
    <div className={cn("flex flex-col gap-1 max-md:w-full", className)}>
      <label htmlFor={id} className="text-xs font-medium text-[#555653]">
        {label}
      </label>
      <input id={id} aria-describedby={hint ? hintId : undefined} className={control} {...props} />
      {hint && (
        <p id={hintId} className="text-xs text-[#667085]">
          {hint}
        </p>
      )}
    </div>
  )
}

/** The bar filters sit in, above a table. On phones it folds behind a "Show filters" button. */
export function FilterBar({ children, onClear }: { children: ReactNode; onClear?: () => void }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="border-b border-[#e4e4e4]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className="flex h-12 w-full items-center gap-2 px-4 text-sm font-medium text-[#171918] md:hidden"
      >
        <SlidersHorizontal aria-hidden="true" className="size-4 text-[#555653]" />
        {open ? "Hide filters" : "Show filters"}
      </button>
      <div
        id={id}
        role="group"
        aria-label="Filters"
        className={cn("flex flex-wrap items-end gap-3 p-4 max-md:flex-col max-md:items-stretch max-md:pt-0", !open && "max-md:hidden")}
      >
        {children}
        {onClear && (
          <button type="button" onClick={onClear} className="h-10 px-2 text-sm font-medium text-blue-500 hover:underline max-md:self-start">
            Clear filters
          </button>
        )}
      </div>
    </div>
  )
}
