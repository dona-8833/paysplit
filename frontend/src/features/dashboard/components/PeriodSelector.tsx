import { useId } from "react"

import { todayIn } from "@/lib/dates"

import { PERIOD_NAMES } from "../hooks"
import { PERIOD_KEYS, type DashboardPeriodQuery, type PeriodKey } from "../types"

const controlClass =
  "h-10 rounded-[12px] border border-[#e4e4e4] bg-[#fff] px-3 font-inter text-sm leading-5 text-[#171918] outline-none focus-visible:border-blue-500 focus-visible:ring-3 focus-visible:ring-blue-500/20"

type PeriodSelectorProps = {
  value: DashboardPeriodQuery
  onChange: (next: DashboardPeriodQuery) => void
  /** The loaded period's dates, e.g. "Dec 01 - Dec 09"; shown on the control. */
  rangeLabel?: string
}

/** The period the dashboard's totals cover; kept in the URL as ?period= (and from/to for Custom). */
export function PeriodSelector({ value, onChange, rangeLabel }: PeriodSelectorProps) {
  const ids = { period: useId(), from: useId(), to: useId() }
  const today = todayIn()
  const invalid = value.key === "custom" && value.from && value.to && value.from > value.to

  return (
    <div className="flex flex-wrap items-end gap-3 font-inter">
      {/* Figma's date pill: it shows the dates; the native select over it picks the period. */}
      <div className="relative flex h-10 items-center gap-2 rounded-[12px] border border-[#e4e4e4] bg-[#f9f9f9] pr-3 pl-4 text-sm leading-5 text-[#171918] focus-within:border-blue-500 focus-within:ring-3 focus-within:ring-blue-500/20">
        <span aria-hidden="true">{rangeLabel ?? PERIOD_NAMES[value.key]}</span>
        <img src="/images/dashboard/chevron-down.svg" alt="" width={16} height={16} className="block size-4" />
        <label htmlFor={ids.period} className="sr-only">
          Period
        </label>
        <select
          id={ids.period}
          value={value.key}
          onChange={(event) => {
            const key = event.target.value as PeriodKey
            onChange(key === "custom" ? { key, from: value.from, to: value.to } : { key })
          }}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {PERIOD_KEYS.map((key) => (
            <option key={key} value={key}>
              {PERIOD_NAMES[key]}
            </option>
          ))}
        </select>
      </div>
      {value.key === "custom" && (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={ids.from} className="text-xs leading-4 text-[#555653]">
              From
            </label>
            <input
              id={ids.from}
              type="date"
              max={value.to ?? today}
              value={value.from ?? ""}
              onChange={(event) => onChange({ ...value, from: event.target.value || undefined })}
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
              min={value.from}
              max={today}
              value={value.to ?? ""}
              onChange={(event) => onChange({ ...value, to: event.target.value || undefined })}
              className={controlClass}
            />
          </div>
          {invalid ? (
            <p role="alert" className="pb-2 text-sm text-destructive">
              The start date must be on or before the end date.
            </p>
          ) : (
            (!value.from || !value.to) && <p className="pb-2 text-sm text-[#555653]">Choose both dates to update the totals.</p>
          )}
        </>
      )}
    </div>
  )
}
