import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { SelectField } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { useWallets } from "@/features/destinations/hooks"
import { isApiError } from "@/lib/api-client"
import { presetRange, todayIn } from "@/lib/dates"
import { formatDayRange } from "@/lib/format"

import { statementPath } from "../api"
import { downloadFile } from "../download"
import { STATEMENT_PRESETS, statementRange, statementSchema, type StatementValues } from "../schemas"
import type { StatementAccount, StatementFormat } from "../types"

/** The message for a failed statement download, in the user's terms. */
function statementError(error: unknown) {
  if (!isApiError(error)) return "We couldn't download your statement. Try again."
  switch (error.code) {
    case "STATEMENT_TOO_LARGE":
      return "This statement has too many transactions for one file. Choose a shorter date range."
    case "STATEMENT_RANGE_INVALID":
      return error.message || "Choose a date range of up to 12 months, ending today or earlier."
    case "ACCOUNT_NOT_FOUND":
      return "We couldn't find that account. Choose another one."
    case "RATE_LIMITED":
      return error.retryAfter
        ? `You've requested several statements just now. Try again in ${error.retryAfter} seconds.`
        : "You've requested several statements just now. Try again in a minute."
    default:
      return error.message || "We couldn't download your statement. Try again."
  }
}

type StatementModalProps = {
  open: boolean
  onClose: () => void
  /** Preselected account, e.g. the wallet whose page opened the modal. */
  account?: StatementAccount
  /** Preselected file type. */
  format?: StatementFormat
}

/** Download a statement of the salary account or one wallet, as CSV or PDF (FR-23). */
export function StatementModal({ open, onClose, account = "salary", format = "pdf" }: StatementModalProps) {
  if (!open) return null
  return <StatementForm account={account} format={format} onClose={onClose} />
}

function StatementForm({ account, format, onClose }: { account: StatementAccount; format: StatementFormat; onClose: () => void }) {
  const today = todayIn()
  const wallets = useWallets().data ?? []
  const initial = presetRange("this_month", today)
  const form = useForm<StatementValues>({
    resolver: zodResolver(statementSchema) as never,
    defaultValues: { account, preset: "this_month", from: initial.from, to: initial.to, format },
  })
  const [status, setStatus] = useState<"idle" | "downloading" | "done">("idle")
  const [error, setError] = useState<string | null>(null)
  const preset = useWatch({ control: form.control, name: "preset" })
  const from = useWatch({ control: form.control, name: "from" })
  const to = useWatch({ control: form.control, name: "to" })
  const range = statementRange({ preset, from, to }, today)
  const { errors } = form.formState

  const accountOptions = [
    { value: "salary", label: "Salary account" },
    ...wallets.filter((wallet) => !wallet.archived_at).map((wallet) => ({ value: `wallet:${wallet.id}`, label: `${wallet.name} (wallet)` })),
  ]

  async function onSubmit(values: StatementValues) {
    const { from: start, to: end } = statementRange(values, today)
    setError(null)
    setStatus("downloading")
    try {
      await downloadFile(
        statementPath(values.account as StatementAccount, start, end, values.format),
        `paysplit-statement-${start}-to-${end}.${values.format}`,
      )
      setStatus("done")
    } catch (caught) {
      setStatus("idle")
      setError(statementError(caught))
    }
  }

  const downloading = status === "downloading"

  return (
    <Modal width={540} onClose={onClose}>
      <TextureHeader title="Download statement" description="Dates and times are in West Africa Time (WAT)." showClose />
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex w-full flex-col">
        <div className="flex w-full flex-col gap-5 px-6 pt-4">
          <Controller
            control={form.control}
            name="account"
            render={({ field }) => (
              <SelectField label="Account" options={accountOptions} error={errors.account?.message} {...field} />
            )}
          />

          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-1.5 text-sm leading-5 font-medium text-ink-700">Period</legend>
            <div className="flex flex-wrap gap-2">
              {STATEMENT_PRESETS.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-center gap-2 rounded-[10px] border border-[#e4e4e4] px-3 py-2 text-sm has-checked:border-blue-500 has-checked:bg-[#eaf6ff] has-focus-visible:ring-3 has-focus-visible:ring-blue-500/30"
                >
                  <input type="radio" value={option.value} {...form.register("preset")} className="sr-only" />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>

          {preset === "custom" ? (
            <div className="flex flex-col gap-4 sm:flex-row">
              <TextField label="From" type="date" max={today} error={errors.from?.message} {...form.register("from")} />
              <TextField label="To" type="date" max={today} error={errors.to?.message} {...form.register("to")} />
            </div>
          ) : (
            <p className="text-sm leading-5 text-ink-600">Covers {formatDayRange(range.from, range.to)} (WAT).</p>
          )}
          {preset === "custom" && <p className="-mt-3 text-xs leading-4 text-ink-600">Up to 12 months.</p>}

          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-1.5 text-sm leading-5 font-medium text-ink-700">Format</legend>
            <div className="flex gap-2">
              {(["pdf", "csv"] as const).map((format) => (
                <label
                  key={format}
                  className="flex cursor-pointer items-center gap-2 rounded-[10px] border border-[#e4e4e4] px-3 py-2 text-sm has-checked:border-blue-500 has-checked:bg-[#eaf6ff] has-focus-visible:ring-3 has-focus-visible:ring-blue-500/30"
                >
                  <input type="radio" value={format} {...form.register("format")} className="sr-only" />
                  {format.toUpperCase()}
                </label>
              ))}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="text-sm leading-5 text-destructive">
              {error}
            </p>
          )}
          <p role="status" aria-live="polite" className="text-sm leading-5 text-ink-600 empty:hidden">
            {downloading ? "Preparing your statement…" : status === "done" ? "Statement downloaded." : ""}
          </p>
        </div>
        <ModalActions className="flex-col sm:flex-row">
          <Button type="button" variant="light-outline" size="xl" onClick={onClose} className="w-full sm:flex-1">
            {status === "done" ? "Close" : "Cancel"}
          </Button>
          <Button type="submit" variant="brand" size="xl" disabled={downloading} aria-disabled={downloading} className="w-full sm:flex-1">
            {downloading ? "Downloading…" : "Download"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
