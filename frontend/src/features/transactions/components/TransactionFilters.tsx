import { useEffect, useId, useRef, useState } from "react"
import { cn } from "cn"

import { useBeneficiaries, useWallets } from "@/features/destinations/hooks"

import { statusPresentation, TYPE_LABELS } from "../labels"
import { SEARCH_MIN_LENGTH } from "../schemas"
import { DISPLAY_STATUSES, TRANSACTION_TYPES, type TransactionFilters } from "../types"

export const SEARCH_DEBOUNCE_MS = 300

const controlClass =
  "h-10 rounded-[12px] border border-[#e4e4e4] bg-[#fff] px-3 font-inter text-base leading-5 text-[#171918] outline-none focus-visible:border-blue-500 sm:text-sm focus-visible:ring-3 focus-visible:ring-blue-500/20"

type MultiSelectProps<T extends string> = {
  label: string
  options: readonly { value: T; label: string }[]
  selected: T[]
  onChange: (values: T[]) => void
}

/** A disclosure with checkboxes; the summary says how many are chosen. */
function MultiSelect<T extends string>({ label, options, selected, onChange }: MultiSelectProps<T>) {
  const ref = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    function close(event: MouseEvent) {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false
    }
    document.addEventListener("click", close)
    return () => document.removeEventListener("click", close)
  }, [])

  return (
    <details ref={ref} className="relative max-sm:static" onKeyDown={(event) => event.key === "Escape" && ref.current && (ref.current.open = false)}>
      <summary className={cn(controlClass, "flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden")}>
        {label}
        {selected.length > 0 && (
          <span className="rounded-full bg-blue-500 px-1.5 text-xs leading-5 text-[#fff]">{selected.length}</span>
        )}
        <img src="/images/dashboard/chevron-down.svg" alt="" width={16} height={16} className="block size-4" />
      </summary>
      {/* Phones: spans the filter row (its positioned parent) so it never runs off the screen. */}
      <fieldset className="absolute z-20 mt-1 flex min-w-[220px] flex-col max-sm:inset-x-0 max-sm:min-w-0 gap-1 rounded-[12px] border border-[#e4e4e4] bg-[#fff] p-2 shadow-ui-xl">
        <legend className="sr-only">{label}</legend>
        {options.map((option) => (
          <label key={option.value} className="flex cursor-pointer items-center gap-2 rounded-[8px] px-2 py-1.5 font-inter text-sm hover:bg-[#f6f6f6]">
            <input
              type="checkbox"
              checked={selected.includes(option.value)}
              onChange={(event) =>
                onChange(event.target.checked ? [...selected, option.value] : selected.filter((value) => value !== option.value))
              }
              className="size-4 accent-blue-500"
            />
            {option.label}
          </label>
        ))}
      </fieldset>
    </details>
  )
}

const TYPE_OPTIONS = TRANSACTION_TYPES.map((value) => ({ value, label: TYPE_LABELS[value] }))
const STATUS_OPTIONS = DISPLAY_STATUSES.map((value) => ({ value, label: statusPresentation(value).label }))

type DestinationOption = { value: string; label: string }

/** Wallets and beneficiaries for the combined select; archived ones go under "Archived". */
function useDestinationGroups() {
  const wallets = useWallets().data ?? []
  const beneficiaries = useBeneficiaries().data ?? []
  const groups: { label: string; options: DestinationOption[] }[] = [
    { label: "Wallets", options: [] },
    { label: "Beneficiaries", options: [] },
    { label: "Archived", options: [] },
  ]
  for (const wallet of wallets) {
    groups[wallet.archived_at ? 2 : 0].options.push({ value: `wallet:${wallet.id}`, label: wallet.archived_at ? `${wallet.name} (wallet)` : wallet.name })
  }
  for (const person of beneficiaries) {
    // The list endpoint may include archived beneficiaries with archived_at set.
    const archived = Boolean((person as { archived_at?: string | null }).archived_at)
    groups[archived ? 2 : 1].options.push({ value: `beneficiary:${person.id}`, label: archived ? `${person.name} (beneficiary)` : person.name })
  }
  return groups.filter((group) => group.options.length > 0)
}

type TransactionFiltersProps = {
  filters: TransactionFilters
  onChange: (next: Partial<TransactionFilters>, options?: { replace?: boolean }) => void
  onClear: () => void
  canClear: boolean
}

/** History filters. Every value lives in the URL, so a filtered view can be shared or reloaded. */
export function TransactionFiltersBar({ filters, onChange, onClear, canClear }: TransactionFiltersProps) {
  const ids = { destination: useId(), from: useId(), to: useId(), search: useId(), hint: useId() }
  const groups = useDestinationGroups()
  const [search, setSearch] = useState(filters.q ?? "")
  const destination = filters.wallet_id ? `wallet:${filters.wallet_id}` : filters.beneficiary_id ? `beneficiary:${filters.beneficiary_id}` : ""

  // Follow the URL when it changes from outside (Clear filters, back button).
  const urlQuery = filters.q ?? ""
  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery)
  if (urlQuery !== lastUrlQuery) {
    setLastUrlQuery(urlQuery)
    setSearch(urlQuery)
  }

  useEffect(() => {
    const value = search.trim()
    if (value === (filters.q ?? "")) return
    if (value.length > 0 && value.length < SEARCH_MIN_LENGTH) return
    const timer = window.setTimeout(() => onChange({ q: value || null }, { replace: true }), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search, filters.q, onChange])

  const tooShort = search.trim().length > 0 && search.trim().length < SEARCH_MIN_LENGTH

  return (
    <div role="search" aria-label="Filter transactions" className="relative flex flex-wrap items-end gap-3 font-inter">
      <div className="flex w-full flex-col gap-1 sm:w-auto">
        <label htmlFor={ids.search} className="text-xs leading-4 text-[#555653]">
          Search
        </label>
        <input
          id={ids.search}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search description or reference"
          aria-describedby={tooShort ? ids.hint : undefined}
          className={cn(controlClass, "w-full sm:w-[260px]")}
        />
        {tooShort && (
          <span id={ids.hint} className="text-xs text-[#555653]">
            Type at least {SEARCH_MIN_LENGTH} characters
          </span>
        )}
      </div>

      <MultiSelect label="Type" options={TYPE_OPTIONS} selected={filters.type} onChange={(type) => onChange({ type })} />
      <MultiSelect label="Status" options={STATUS_OPTIONS} selected={filters.status} onChange={(status) => onChange({ status })} />

      <div className="flex flex-col gap-1">
        <label htmlFor={ids.destination} className="text-xs leading-4 text-[#555653]">
          Wallet or beneficiary
        </label>
        <select
          id={ids.destination}
          value={destination}
          onChange={(event) => {
            const [kind, id] = event.target.value.split(":")
            onChange({ wallet_id: kind === "wallet" ? id : null, beneficiary_id: kind === "beneficiary" ? id : null })
          }}
          className={cn(controlClass, "w-[200px] cursor-pointer")}
        >
          <option value="">All</option>
          {groups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={ids.from} className="text-xs leading-4 text-[#555653]">
          From
        </label>
        <input
          id={ids.from}
          type="date"
          value={filters.from ?? ""}
          max={filters.to ?? undefined}
          onChange={(event) => onChange({ from: event.target.value || null })}
          className={controlClass}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.to} className="text-xs leading-4 text-[#555653]">
          To
        </label>
        <input
          id={ids.to}
          type="date"
          value={filters.to ?? ""}
          min={filters.from ?? undefined}
          onChange={(event) => onChange({ to: event.target.value || null })}
          className={controlClass}
        />
      </div>

      {canClear && (
        <button type="button" onClick={onClear} className="h-10 rounded-[12px] px-3 text-sm text-blue-500 hover:bg-[#eaf6ff]">
          Clear filters
        </button>
      )}
    </div>
  )
}
