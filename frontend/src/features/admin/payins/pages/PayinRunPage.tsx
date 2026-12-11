import { useEffect, useRef, useState } from "react"
import { ExternalLink } from "lucide-react"
import { Link, useParams } from "react-router"

import { CopyButton } from "@/components/common/CopyButton"
import { MoneyText } from "@/components/common/MoneyText"
import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { AllocationsTable, type AllocationRowData } from "@/features/splits/components/AllocationsTable"
import { useCountdown } from "@/hooks/useCountdown"
import { isApiError } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"
import { useIdempotencyKey, useSingleFlight } from "@/lib/idempotency"
import { formatMinorNaira, formatPayCycle } from "@/lib/format"

import { AdminPageHeader, DetailList, EnvironmentBadge, InlineError, Panel, Timeline } from "../../components/AdminUi"
import { IfPermitted, RequirePermission } from "../../components/IfPermitted"
import { RunStatusBadge } from "../../components/StatusBits"
import { clock, watDateTime } from "../../lib/format"
import { executionPath, userPath } from "../../lib/paths"
import { instructionAccountNumber } from "../api"
import { useCancelPayin, useCheckPayin, usePayin, useSplitPayin } from "../hooks"
import { isRunActive, METHOD_LABELS, type PayinAllocation, type PayinRunDetail } from "../schemas"

export function PayinRunPage() {
  return (
    <RequirePermission permission="payins_read">
      <PayinRun />
    </RequirePermission>
  )
}

const secondsUntil = (iso: string | null) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 1000)) : 0)

/** /admin/payins/:runId (FR-32). Polls every 5 s while the run is moving and the tab is visible. */
function PayinRun() {
  const { runId = "" } = useParams()
  const run = usePayin(runId)
  const crumbs = [{ label: "Pay-ins", to: "/admin/payins" }, { label: run.data?.reference ?? "Run" }]

  if (run.isError && !run.data) {
    return (
      <div className="flex w-full max-w-[1280px] flex-col">
        <AdminPageHeader title="Pay-in run" breadcrumbs={crumbs} />
        {isApiError(run.error) && run.error.status === 404 ? (
          <ResourceNotFound backTo="/admin/payins" backLabel="Back to pay-ins" />
        ) : (
          <InlineError what="this pay-in run" error={run.error} onRetry={() => void run.refetch()} />
        )}
      </div>
    )
  }
  if (!run.data) return <SectionSkeleton label="Loading pay-in run" lines={6} />
  return <RunBody run={run.data} crumbs={crumbs} />
}

function RunBody({ run, crumbs }: { run: PayinRunDetail; crumbs: { label: string; to?: string }[] }) {
  const [announcement, setAnnouncement] = useState("")
  const previous = useRef(run.overall_status)
  useEffect(() => {
    if (previous.current !== run.overall_status) {
      previous.current = run.overall_status
      setAnnouncement(`Status changed: ${run.overall_status_label}`)
    }
  }, [run.overall_status, run.overall_status_label])

  const confirmedDiffers = run.amount_confirmed_minor !== null && run.amount_confirmed_minor !== run.amount_submitted_minor

  return (
    <div className="flex w-full max-w-[1280px] flex-col gap-5">
      <AdminPageHeader
        title={<span className="font-mono">{run.reference}</span>}
        metaTitle={`Pay-in ${run.reference}`}
        breadcrumbs={crumbs}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <RunStatusBadge status={run.overall_status} label={run.overall_status_label} />
            <EnvironmentBadge label={run.environment.label} />
            <span>{METHOD_LABELS[run.method] ?? run.method}</span>
          </span>
        }
        actions={<RunActions run={run} />}
      />
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel id="run-details" title="Details">
          <DetailList
            items={[
              [
                "User",
                <Link to={userPath(run.user.id)} className="text-blue-600 hover:underline">
                  {run.user.full_name}
                </Link>,
              ],
              ["Started by", run.admin.full_name],
              ["Created", watDateTime(run.created_at)],
              ["Closed", run.closed_at ? watDateTime(run.closed_at) : "Still open"],
              ["Provider reference", run.provider_reference ? <span className="font-mono text-xs">{run.provider_reference}</span> : "—"],
              ["Note", run.note ?? "—"],
            ]}
          />
        </Panel>
        <Panel id="run-amounts" title="Amounts">
          <DetailList
            items={[
              ["Submitted", <MoneyText minor={run.amount_submitted_minor} className="text-lg font-medium" />],
              [
                "Confirmed",
                run.amount_confirmed_minor === null ? (
                  <span className="text-[#667085]">Not confirmed yet</span>
                ) : (
                  <span className="flex flex-col">
                    <MoneyText minor={run.amount_confirmed_minor} className="text-lg font-medium" />
                    {confirmedDiffers && <span className="rounded-[8px] bg-[#fff8eb] px-2 py-1 text-xs text-[#8a5a00]">Paystack confirmed a different amount</span>}
                  </span>
                ),
              ],
            ]}
          />
          {run.salary_payment && (
            <p className="text-sm text-[#555653]">
              Salary payment {run.salary_payment.reference ?? ""} ·{" "}
              {run.salary_payment.pay_cycle ? `${formatPayCycle(run.salary_payment.pay_cycle)} pay cycle` : "no pay cycle"}
            </p>
          )}
        </Panel>
      </div>
      {run.instructions && run.method === "demo_bank" && run.overall_status === "awaiting_payment" && <Instructions run={run} />}
      <SplitResult run={run} />
      <Timeline events={run.timeline} id="run-timeline" />
    </div>
  )
}

function Instructions({ run }: { run: PayinRunDetail }) {
  const instructions = run.instructions!
  const accountNumber = instructionAccountNumber(run.id)
  const left = useCountdown(secondsUntil(run.expires_at))
  const rows: [string, string, string | null][] = [
    ["Bank", instructions.bank_name, null],
    ["Account name", instructions.account_name, null],
    ["Account number", accountNumber ?? "", "account number"],
    ["Amount", formatMinorNaira(instructions.amount_minor), "amount"],
    ["Narration", instructions.narration, "narration"],
  ]
  return (
    <Panel id="instructions" title="Pay this into the salary account from Paystack's demo bank app">
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {rows.map(([label, value, copyLabel]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-xs text-[#555653]">{label}</dt>
            <dd className="flex items-center gap-1 font-medium">
              <span className={label === "Account number" || label === "Narration" ? "font-mono" : undefined}>{value}</span>
              {copyLabel && value && <CopyButton value={copyLabel === "amount" ? String(instructions.amount_minor / 100) : value} label={copyLabel} className="p-0" />}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-[#555653]">Use the narration so PaySplit can match the payment to this run.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="brand" className="h-10 gap-2 rounded-[12px] px-4">
          <a href={instructions.app_url} target="_blank" rel="noopener noreferrer">
            Open the demo bank app <ExternalLink aria-hidden="true" className="size-4" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </Button>
        <span className="text-sm text-[#555653]">{left.remaining > 0 ? `Time left: ${clock(left.remaining)}` : "These instructions have expired."}</span>
      </div>
    </Panel>
  )
}

const toRow = (allocation: PayinAllocation): AllocationRowData => ({
  id: `${allocation.position}-${allocation.rule_id ?? allocation.rule_name}`,
  position: allocation.position,
  priority: allocation.priority,
  rule_name: allocation.rule_name,
  rule_deleted: allocation.rule_deleted,
  destination: allocation.destination,
  method: allocation.method,
  value: allocation.value,
  requested_minor: allocation.requested_minor,
  actual_minor: allocation.allocated_minor,
  status: allocation.status,
  reason_code: allocation.reason_code,
  reason_message: allocation.reason_message,
  transaction: allocation.transaction,
})

function SplitResult({ run }: { run: PayinRunDetail }) {
  const split = run.split
  return (
    <section aria-labelledby="split-result" className="flex flex-col gap-3 rounded-[20px] border border-[#e4e4e4] bg-[#fff] pb-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <h2 id="split-result" className="text-lg leading-[22px] font-medium">
          Split result
        </h2>
        {split && (
          <span className="flex items-center gap-2 text-sm">
            <Link to={executionPath(run.user.id, split.execution_id)} className="font-mono text-blue-600 hover:underline">
              {split.reference}
            </Link>
            <StatusBadge tone={split.status === "successful" ? "success" : split.status === "failed" ? "danger" : split.status === "partially_completed" ? "attention" : "info"} label={split.status_label} />
          </span>
        )}
      </div>
      {split ? (
        <>
          <AllocationsTable
            labelledBy="split-result"
            allocations={split.allocations.map(toRow)}
            renderTransaction={(transaction) => (
              <Link to={executionPath(run.user.id, split.execution_id)} className="font-mono text-xs text-blue-600 hover:underline">
                {transaction.reference}
              </Link>
            )}
          />
          <div className="px-4">
            <DetailList
              className="lg:grid-cols-4"
              items={[
                ["To wallets", <MoneyText minor={split.allocated_wallets_minor} />],
                ["To beneficiaries", <MoneyText minor={split.transferred_beneficiaries_minor} />],
                ["Pending", <MoneyText minor={split.pending_minor} />],
                ["Remaining in salary account", <MoneyText minor={split.remaining_minor} />],
              ]}
            />
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-3 px-4 pb-3 text-sm text-[#555653]">
          <p>
            {run.salary_payment?.skipped_message ??
              (isRunActive(run.overall_status) ? "The split runs once the payment is confirmed." : "This run wasn't split.")}
          </p>
          {run.actions.can_split_now && <SplitNow runId={run.id} amountMinor={run.salary_payment?.amount_minor ?? run.amount_submitted_minor} />}
        </div>
      )}
    </section>
  )
}

function SplitNow({ runId, amountMinor }: { runId: string; amountMinor: number }) {
  const [open, setOpen] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const split = useSplitPayin(runId)
  const key = useIdempotencyKey([runId, "split"])
  const once = useSingleFlight()

  const confirm = () =>
    once(async () => {
      setProblem(null)
      try {
        await split.mutateAsync(key.current())
        key.settle()
        setOpen(false)
      } catch (error) {
        key.settle(error)
        setProblem(isApiError(error) && error.code === "SPLIT_NOT_AVAILABLE" ? error.message || "This payment can't be split now." : errorMessage(error))
      }
    })

  return (
    <>
      <IfPermitted permission="payins_manage" lockedLabel="Split this payment">
        <Button type="button" variant="brand" className="h-10 rounded-[12px] px-4" onClick={() => setOpen(true)}>
          Split this payment
        </Button>
      </IfPermitted>
      {open && (
        <Modal width={460} onClose={() => !split.isPending && setOpen(false)}>
          <ModalHeader showIcon={false} title="Split this payment?" description={`This runs the user's split rules on ${formatMinorNaira(amountMinor)} now.`} />
          {problem && (
            <p role="alert" className="px-6 text-sm text-[#a03d3d]">
              {problem}
            </p>
          )}
          <ModalActions className="flex-col sm:flex-row">
            <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" disabled={split.isPending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="brand" size="xl" className="sm:flex-1" disabled={split.isPending} onClick={() => void confirm()}>
              {split.isPending ? "Splitting…" : "Split now"}
            </Button>
          </ModalActions>
        </Modal>
      )}
    </>
  )
}

function RunActions({ run }: { run: PayinRunDetail }) {
  const check = useCheckPayin(run.id)
  const cancel = useCancelPayin(run.id)
  const wait = useCountdown(secondsUntil(run.actions.check_available_at))
  const [problem, setProblem] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)

  useEffect(() => {
    wait.start(secondsUntil(run.actions.check_available_at))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.actions.check_available_at])

  async function runCheck() {
    setProblem(null)
    try {
      await check.mutateAsync(undefined)
    } catch (error) {
      if (isApiError(error) && error.code === "REQUERY_TOO_SOON") {
        wait.start(Number(error.details?.retry_after_seconds) || error.retryAfter || 30)
      } else setProblem(errorMessage(error))
    }
  }

  async function runCancel() {
    setProblem(null)
    try {
      await cancel.mutateAsync(undefined)
      setConfirmCancel(false)
    } catch (error) {
      setConfirmCancel(false)
      setProblem(isApiError(error) && error.code === "PAYIN_NOT_CANCELLABLE" ? error.message || "This run can't be cancelled any more." : errorMessage(error))
    }
  }

  const waiting = wait.remaining > 0
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap gap-2">
        {run.actions.can_check_provider && (
          <IfPermitted permission="payins_manage" lockedLabel="Check with Paystack">
            <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4" disabled={waiting || check.isPending} onClick={() => void runCheck()}>
              {check.isPending ? "Checking…" : waiting ? `Available in ${clock(wait.remaining)}` : "Check with Paystack"}
            </Button>
          </IfPermitted>
        )}
        {run.actions.can_cancel && (
          <IfPermitted permission="payins_manage" lockedLabel="Cancel run">
            <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4 text-[#a03d3d]" onClick={() => setConfirmCancel(true)}>
              Cancel run
            </Button>
          </IfPermitted>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-[#a03d3d]">
          {problem}
        </p>
      )}
      {confirmCancel && (
        <Modal width={420} onClose={() => !cancel.isPending && setConfirmCancel(false)}>
          <ModalHeader showIcon={false} title="Cancel this run?" description="Payment instructions stop working. A payment already sent is still matched by Paystack." />
          <ModalActions className="flex-col sm:flex-row">
            <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={() => setConfirmCancel(false)} disabled={cancel.isPending}>
              Keep it
            </Button>
            <Button type="button" size="xl" className="bg-[#d92d20] text-[#fff] hover:bg-[#b42318] sm:flex-1" disabled={cancel.isPending} onClick={() => void runCancel()}>
              {cancel.isPending ? "Cancelling…" : "Cancel run"}
            </Button>
          </ModalActions>
        </Modal>
      )}
    </div>
  )
}
