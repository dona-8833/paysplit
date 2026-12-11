import { useId, useState, type FormEvent } from "react"
import { cn } from "cn"
import { Info } from "lucide-react"
import { Tooltip } from "radix-ui"
import { Link } from "react-router"

import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/ui/select-field"
import { SALARY_SCHEDULE_PATH } from "@/features/settings/sections"
import { formatDate, previousMonthName } from "@/lib/format"

import { useSalarySchedule, useUpdateSalarySchedule } from "../hooks"
import { SALARY_DAYS, SHORT_MONTH_HELP } from "../schedule"
import type { SalarySchedule } from "../types"
import { ConfirmSalaryDayDialog } from "./ConfirmSalaryDayDialog"

const ESTIMATE_HELP = "An estimate from your salary day. Splits start only when your salary is confirmed."

/** "Estimate" info icon with an explanation, reachable by keyboard and screen readers. */
export function EstimateHint({ text = ESTIMATE_HELP, tone = "dark" }: { text?: string; tone?: "dark" | "light" }) {
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            aria-label={`Estimate: ${text}`}
            className={cn(
              "inline-flex size-5 shrink-0 items-center justify-center rounded-full transition-colors",
              tone === "dark" ? "text-ink-500 hover:bg-[#eef2f6]" : "text-[#c1c1c1] hover:bg-[rgb(255_255_255/10%)]",
            )}
          >
            <Info aria-hidden="true" className="size-4" />
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="top"
            sideOffset={6}
            className="z-[70] max-w-[260px] rounded-[10px] bg-ink-900 px-3 py-2 font-inter text-xs leading-4 text-[#fff] shadow-lg"
          >
            {text}
            <Tooltip.Arrow className="fill-ink-900" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  )
}

/** The current cycle in words. Awaited is a warning, never a success; only "received" is. */
export function CycleBadge({ schedule }: { schedule: SalarySchedule }) {
  if (schedule.cycle_status === "awaited" && schedule.next_expected_salary_date) {
    const month = previousMonthName(schedule.next_expected_salary_date)
    return <StatusBadge tone="pending" label={`Salary for ${month} hasn't arrived yet`} />
  }
  if (schedule.cycle_status === "received") return <StatusBadge tone="success" label="Salary received" />
  return null
}

type ExpectedSalaryProps = {
  className?: string
  /** Where "Set your salary day" goes when none is set. */
  setDayTo?: string
}

/** "Next expected salary: <date>" with the cycle's status, or a prompt to set the day (FR-08). */
export function ExpectedSalary({ className, setDayTo = SALARY_SCHEDULE_PATH }: ExpectedSalaryProps) {
  const schedule = useSalarySchedule()
  if (schedule.isPending || schedule.isError) return null
  const data = schedule.data
  return (
    <div aria-live="polite" className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-5 text-[#555653]", className)}>
      {data.expected_salary_day === null || !data.next_expected_salary_date ? (
        <>
          <span>No salary day set.</span>
          <Link to={setDayTo} className="font-medium text-blue-500 hover:underline">
            Set your salary day
          </Link>
        </>
      ) : (
        <>
          <span>
            Next expected salary: <span className="font-medium text-[#171918]">{formatDate(data.next_expected_salary_date)}</span>
          </span>
          <EstimateHint />
          <CycleBadge schedule={data} />
        </>
      )}
    </div>
  )
}

/** "Next expected split: <date> (estimate; …)" for the split rules page. Never claims a split ran. */
export function ExpectedSplit({ className }: { className?: string }) {
  const schedule = useSalarySchedule()
  const date = schedule.data?.next_expected_split_date
  if (!date) return null
  return (
    <p className={cn("font-inter text-sm leading-5 text-ink-600", className)}>
      Next expected split: <span className="font-medium text-ink-900">{formatDate(date)}</span> (estimate; splits start
      when your salary is confirmed)
    </p>
  )
}

type SalaryDayFormProps = {
  /** Called after the day is saved. */
  onSaved?: () => void
  submitLabel?: string
  /** Show the change, its impact and then the new expected dates in a dialog (settings). */
  confirmChange?: boolean
}

/** Day of the month the salary usually arrives (1–31); PUT /me/salary-schedule. */
export function SalaryDayForm({ onSaved, submitLabel = "Save salary day", confirmChange = false }: SalaryDayFormProps) {
  const schedule = useSalarySchedule()
  const update = useUpdateSalarySchedule()
  const helpId = useId()
  const [chosen, setChosen] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const current = schedule.data?.expected_salary_day
  const value = chosen ?? (current ? String(current) : "")

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!value) return
    if (confirmChange) {
      setConfirming(true)
      return
    }
    setSaved(false)
    try {
      await update.mutateAsync(Number(value))
      setChosen(null)
      setSaved(true)
      onSaved?.()
    } catch {
      // Shown below from update.error.
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3 font-inter">
      <SelectField
        label="Expected salary day"
        options={SALARY_DAYS}
        placeholder="Choose a day"
        value={value}
        aria-describedby={helpId}
        onChange={(event) => {
          setChosen(event.target.value)
          setSaved(false)
        }}
      />
      <p id={helpId} className="text-sm leading-5 text-ink-600">
        {SHORT_MONTH_HELP}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="brand" disabled={!value || update.isPending}>
          {update.isPending ? "Saving…" : submitLabel}
        </Button>
        <span role="status" className="text-sm leading-5 text-[#3f7a4c]">
          {saved ? "Salary day saved." : ""}
        </span>
      </div>
      {update.isError && !confirmChange && (
        <p role="alert" className="text-sm leading-5 text-destructive">
          We couldn&apos;t save your salary day. Please try again.
        </p>
      )}
      {confirming && (
        <ConfirmSalaryDayDialog
          currentDay={current ?? null}
          newDay={Number(value)}
          impactNote={schedule.data?.impact_note ?? null}
          onConfirm={async () => {
            const next = await update.mutateAsync(Number(value))
            setChosen(null)
            setSaved(true)
            onSaved?.()
            return next
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </form>
  )
}

/** Salary day form with the next expected date under it (settings and salary account page). */
export function SalaryScheduleSection() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 font-inter">
        <h2 className="text-lg leading-6 font-medium text-ink-900">Salary schedule</h2>
        <p className="text-sm leading-5 text-ink-600">When your salary usually arrives. We use it to estimate your next split.</p>
      </div>
      <SalaryDayForm />
      <ExpectedSalary />
    </div>
  )
}
