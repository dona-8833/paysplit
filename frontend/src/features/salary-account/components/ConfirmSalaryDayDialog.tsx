import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { describeError } from "@/features/auth/errors"
import { formatDate, ordinal } from "@/lib/format"

import type { SalarySchedule } from "../types"

const DEFAULT_IMPACT =
  "Your expected salary and split dates move to match. Splits still start only when your salary actually arrives."

type ConfirmSalaryDayDialogProps = {
  currentDay: number | null
  newDay: number
  /** The server's note on what a change does, from the current schedule. */
  impactNote: string | null
  onConfirm: () => Promise<SalarySchedule>
  onClose: () => void
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <dt className="text-sm leading-5 text-ink-600">{label}</dt>
      <dd className="text-sm leading-5 font-medium text-ink-900">{value}</dd>
    </div>
  )
}

/** Shows the change and its impact before saving, then the new expected dates the server worked out. */
export function ConfirmSalaryDayDialog({ currentDay, newDay, impactNote, onConfirm, onClose }: ConfirmSalaryDayDialogProps) {
  const [saved, setSaved] = useState<SalarySchedule | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirm() {
    setPending(true)
    setError(null)
    try {
      setSaved(await onConfirm())
    } catch (failure) {
      setError(describeError(failure))
    } finally {
      setPending(false)
    }
  }

  if (saved) {
    return (
      <Modal width={480} onClose={onClose}>
        <ModalHeader title="Salary day changed" description={`We now expect your salary on the ${ordinal(newDay)} of each month.`} />
        <div className="flex w-full flex-col gap-3 px-6 font-inter">
          <dl className="divide-y divide-[#efefef]">
            {saved.next_expected_salary_date && (
              <Row label="Expected next salary" value={formatDate(saved.next_expected_salary_date)} />
            )}
            {saved.next_expected_split_date && (
              <Row label="Expected next split" value={formatDate(saved.next_expected_split_date)} />
            )}
          </dl>
          {saved.impact_note && <p className="text-sm leading-5 text-ink-600">{saved.impact_note}</p>}
        </div>
        <ModalActions>
          <Button type="button" variant="brand" size="xl" className="w-full" onClick={onClose}>
            Done
          </Button>
        </ModalActions>
      </Modal>
    )
  }

  return (
    <Modal width={480} onClose={onClose}>
      <ModalHeader title="Change your salary day?" />
      <div className="flex w-full flex-col gap-3 px-6 font-inter">
        <dl className="divide-y divide-[#efefef]">
          <Row label="Current salary day" value={currentDay ? ordinal(currentDay) : "Not set"} />
          <Row label="New salary day" value={ordinal(newDay)} />
        </dl>
        <p className="text-sm leading-5 text-ink-600">{impactNote ?? DEFAULT_IMPACT}</p>
        <FormAlert message={error} />
      </div>
      <ModalActions className="flex-col sm:flex-row">
        <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" variant="brand" size="xl" className="sm:flex-1" disabled={pending} onClick={() => void confirm()}>
          {pending ? "Saving…" : "Change salary day"}
        </Button>
      </ModalActions>
    </Modal>
  )
}
