import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { ConfirmSalaryDayDialog } from "@/features/salary-account/components/ConfirmSalaryDayDialog"
import { useSalarySchedule, useUpdateSalarySchedule } from "@/features/salary-account/hooks"
import { SALARY_DAYS, SHORT_MONTH_HELP } from "@/features/salary-account/schedule"
import type { SalarySchedule } from "@/features/salary-account/types"
import { formatAmountInput, parseAmountInput } from "@/lib/format"
import { toast } from "@/lib/toast"

import { SettingsSection } from "./SettingsSection"

const EMPLOYER_MAX = 100
const CURRENCIES = ["NGN"] as const

type Values = { employer: string; salary: string; day: string }
type Errors = Partial<Record<keyof Values | "form", string>>

function valuesFrom(schedule: SalarySchedule): Values {
  return {
    employer: schedule.employer_name ?? "",
    salary: schedule.monthly_salary_minor ? String(Math.round(schedule.monthly_salary_minor / 100)) : "",
    day: schedule.expected_salary_day ? String(schedule.expected_salary_day) : "",
  }
}

function validate(values: Values): Errors {
  const errors: Errors = {}
  const employer = values.employer.trim()
  if (!employer) errors.employer = "Enter your employer"
  else if (employer.length > EMPLOYER_MAX) errors.employer = `Keep it under ${EMPLOYER_MAX} characters`
  if (!values.salary || Number(values.salary) <= 0) errors.salary = "Enter your monthly salary"
  if (!values.day) errors.day = "Choose the day your salary usually arrives"
  return errors
}

/** Profile page "Salary Income Source": employer, monthly salary and payday (PUT /me/salary-schedule). */
export function IncomeSourceForm() {
  const schedule = useSalarySchedule()
  return (
    <SettingsSection title="Salary Income Source" anchor="salary-schedule" cardClassName="flex flex-col gap-4 pt-[13px] pb-[15px]">
      {schedule.isPending ? (
        <SectionSkeleton label="Loading your salary details" lines={3} className="p-0" />
      ) : schedule.isError ? (
        <SectionError what="your salary details" onRetry={() => void schedule.refetch()} className="p-0" />
      ) : (
        <IncomeFields schedule={schedule.data} />
      )}
    </SettingsSection>
  )
}

function IncomeFields({ schedule }: { schedule: SalarySchedule }) {
  const update = useUpdateSalarySchedule()
  const saved = valuesFrom(schedule)
  // null until edited, so the fields follow the server while nothing has been typed.
  const [draft, setDraft] = useState<Values | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [confirming, setConfirming] = useState(false)
  const values = draft ?? saved
  const dirty = draft !== null && (Object.keys(saved) as (keyof Values)[]).some((key) => draft[key] !== saved[key])

  function change(patch: Partial<Values>) {
    setDraft({ ...values, ...patch })
    setErrors({})
  }

  function save() {
    return update.mutateAsync({
      day: Number(values.day),
      income: { employer_name: values.employer.trim(), monthly_salary_minor: Number(values.salary) * 100 },
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length) return
    // A new payday moves the expected dates: show what changes before saving (as on the salary day form).
    if (schedule.expected_salary_day && values.day !== saved.day) {
      setConfirming(true)
      return
    }
    try {
      await save()
      setDraft(null)
      toast({ message: "Salary details saved." })
    } catch {
      setErrors({ form: "We couldn't save your salary details. Please try again." })
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} aria-label="Salary income source" className="flex flex-col gap-4 font-inter">
      <TextField
        label="Employer"
        placeholder="Talent Nation"
        autoComplete="organization"
        maxLength={EMPLOYER_MAX}
        value={values.employer}
        onChange={(event) => change({ employer: event.target.value })}
        error={errors.employer}
      />
      <div className="flex w-full flex-col items-start gap-x-[21px] gap-y-4 sm:flex-row">
        <TextField
          label="Monthly Salary Amount"
          inputMode="numeric"
          placeholder="₦850,000"
          leadingSelect={{ label: "Currency", value: "NGN", options: CURRENCIES, onChange: () => {} }}
          value={formatAmountInput(values.salary)}
          onChange={(event) => change({ salary: parseAmountInput(event.target.value) })}
          error={errors.salary}
        />
        <SelectField
          label="Expected Payday Day of Month"
          options={SALARY_DAYS}
          placeholder="Choose a day"
          value={values.day}
          aria-describedby="income-payday-help"
          onChange={(event) => change({ day: event.target.value })}
          error={errors.day}
        />
      </div>
      {/* Only days some months don't have need the note; it stays available to screen readers. */}
      <p id="income-payday-help" className={Number(values.day) >= 29 ? "-mt-2 text-sm leading-5 text-ink-600" : "sr-only"}>
        {SHORT_MONTH_HELP}
      </p>
      {errors.form && (
        <p role="alert" className="text-sm leading-5 text-destructive">
          {errors.form}
        </p>
      )}
      {dirty && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button
            type="button"
            variant="light-outline"
            className="h-10 rounded-[12px] px-4"
            onClick={() => {
              setDraft(null)
              setErrors({})
            }}
          >
            Discard
          </Button>
          <Button type="submit" variant="brand" className="h-10 rounded-[12px] px-4" disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      )}
      {confirming && (
        <ConfirmSalaryDayDialog
          currentDay={schedule.expected_salary_day}
          newDay={Number(values.day)}
          impactNote={schedule.impact_note ?? null}
          onConfirm={async () => {
            const next = await save()
            setDraft(null)
            return next
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </form>
  )
}
