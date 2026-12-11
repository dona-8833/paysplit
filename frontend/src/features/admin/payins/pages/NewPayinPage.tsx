import { useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { AmountInput } from "@/components/common/AmountInput"
import { MaskedField } from "@/components/common/MaskedField"
import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { allocationValueText, destinationCategory, ruleValueText } from "@/features/split-rules/format"
import { expectedOutcomeText } from "@/features/splits/format"
import { isApiError } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"
import { isUnconfirmed, useIdempotencyKey, useSingleFlight } from "@/lib/idempotency"
import { formatMinorNaira } from "@/lib/format"
import { parseNairaToKobo } from "@/lib/money"

import { AdminPageHeader, DetailList, Panel, QueryBoundary, TestTag } from "../../components/AdminUi"
import { DataTable } from "../../components/DataTable"
import { RequirePermission } from "../../components/IfPermitted"
import { UserPicker } from "../../components/UserPicker"
import { useDebouncedValue } from "../../lib/debounce"
import { payinPath } from "../../lib/paths"
import { useEnvironmentLabel } from "../../overview/hooks"
import { usePayinPreview, usePayinReview, useStartPayin } from "../hooks"
import type { PayinReview } from "../schemas"

const NOTE_MAX = 200
const UNCONFIRMED_START = "We couldn't confirm this started. Check the pay-ins list before trying again."

export function NewPayinPage() {
  return (
    <RequirePermission permission="payins_create">
      <NewPayin />
    </RequirePermission>
  )
}

/** /admin/payins/new?user_id=… (FR-32): choose an eligible user, review and estimate, then confirm. */
function NewPayin() {
  const [params, setParams] = useSearchParams()
  const userId = params.get("user_id")
  const crumbs = [{ label: "Pay-ins", to: "/admin/payins" }, { label: "Start a pay-in" }]

  return (
    <div className="flex w-full max-w-[1100px] flex-col gap-5">
      <AdminPageHeader title="Start a test pay-in" metaTitle="Start a pay-in" breadcrumbs={crumbs} />
      <ol aria-label="Steps" className="flex flex-wrap gap-2 text-sm">
        {["Choose user", "Review", "Confirm"].map((step, index) => (
          <li
            key={step}
            aria-current={(userId ? 1 : 0) === index ? "step" : undefined}
            className="rounded-full border border-[#e4e4e4] bg-[#fff] px-3 py-1 aria-[current=step]:border-blue-500 aria-[current=step]:text-blue-700"
          >
            {index + 1}. {step}
          </li>
        ))}
      </ol>
      {!userId ? (
        <Panel id="choose-user" title="Choose a user">
          <p className="text-sm text-[#555653]">Only users who can receive a pay-in can be chosen.</p>
          <UserPicker label="User" eligibleOnly onSelect={(user) => setParams({ user_id: user.id })} />
        </Panel>
      ) : (
        <Review userId={userId} onChangeUser={() => setParams({})} />
      )}
    </div>
  )
}

function Review({ userId, onChangeUser }: { userId: string; onChangeUser: () => void }) {
  const review = usePayinReview(userId)
  return (
    <QueryBoundary query={review} what="this user's pay-in review" lines={6}>
      {() => <ReviewForm key={userId} review={review.data!} onChangeUser={onChangeUser} />}
    </QueryBoundary>
  )
}

function ReviewForm({ review, onChangeUser }: { review: PayinReview; onChangeUser: () => void }) {
  const [amountText, setAmountText] = useState("")
  const [note, setNote] = useState("")
  const [amountError, setAmountError] = useState<string>()
  const [confirming, setConfirming] = useState(false)
  const parsed = parseNairaToKobo(amountText)
  const { min_minor: min, max_minor: max } = review.limits
  const inRange = parsed.ok && parsed.minor >= min && parsed.minor <= max
  const settledAmount = useDebouncedValue(inRange && parsed.ok ? parsed.minor : null, 400)
  const preview = usePayinPreview(review.user.id, settledAmount)

  function validate() {
    if (!parsed.ok) return parsed.error
    if (parsed.minor < min) return `Enter at least ${formatMinorNaira(min)}`
    if (parsed.minor > max) return `Enter at most ${formatMinorNaira(max)}`
    return undefined
  }

  if (!review.eligibility.eligible) {
    return (
      <Panel id="not-eligible" title={review.user.full_name}>
        <p role="alert" className="text-sm text-[#8a5a12]">
          Not eligible: {review.eligibility.reason ?? "this user can't receive a pay-in."}
        </p>
        <button type="button" onClick={onChangeUser} className="self-start text-sm font-medium text-blue-600 hover:underline">
          Choose another user
        </button>
      </Panel>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {review.warnings.length > 0 && (
        <ul aria-label="Warnings" className="flex flex-col gap-2">
          {review.warnings.map((warning) => (
            <li key={warning.code} role="alert" className="rounded-[12px] border border-[#f5c46b] bg-[#fff8eb] px-4 py-3 text-sm leading-5 text-[#7a4b00]">
              {warning.message}
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          id="review-user"
          title="User"
          actions={
            <button type="button" onClick={onChangeUser} className="text-sm font-medium text-blue-600 hover:underline">
              Change
            </button>
          }
        >
          <DetailList items={[["Name", review.user.full_name], ["Email", review.user.email]]} />
        </Panel>
        <Panel id="review-account" title="Salary account">
          <DetailList
            items={[
              ["Account name", review.salary_account.account_name],
              ["Account number", <MaskedField label="Account" value={review.salary_account.account_number_masked} />],
              ["Bank", <span className="flex items-center gap-2">{review.salary_account.bank_name} {review.salary_account.is_test && <TestTag />}</span>],
            ]}
          />
        </Panel>
      </div>
      <Panel id="review-rules" title="Active rules, in execution order" className="p-0 sm:p-0 [&>div:first-child]:px-4 [&>div:first-child]:pt-4">
        <DataTable
          caption="Active rules"
          rows={[...review.active_rules].sort((a, b) => a.priority - b.priority)}
          rowKey={(rule) => rule.id}
          isPending={false}
          isError={false}
          onRetry={() => undefined}
          empty={<p className="text-sm text-[#555653]">No split rules</p>}
          columns={[
            { key: "priority", header: "Priority", cell: (rule) => <span className="tabular-nums">{rule.priority}</span> },
            { key: "name", header: "Rule", cell: (rule) => rule.name },
            {
              key: "destination",
              header: "Destination",
              cell: (rule) => (
                <span className="flex flex-col">
                  {rule.destination.name}
                  <span className="text-xs text-[#555653]">
                    {destinationCategory(rule.destination)}
                    {rule.destination.masked_account ? ` · ${rule.destination.masked_account}` : ""}
                  </span>
                </span>
              ),
            },
            { key: "method", header: "Method", cell: (rule) => (rule.method === "percentage" ? "Percentage" : "Fixed amount") },
            { key: "value", header: "Value", cell: (rule) => ruleValueText(rule) },
            {
              key: "readiness",
              header: "Ready",
              cell: (rule) =>
                rule.readiness.can_execute ? (
                  <StatusBadge tone="success" label="Ready" />
                ) : (
                  <span className="text-xs text-[#8a5a12]">Not running yet: {rule.readiness.reasons[0]?.message ?? "not ready"}</span>
                ),
            },
          ]}
        />
      </Panel>
      <Panel id="amount-panel" title="Amount">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            const problem = validate()
            setAmountError(problem)
            if (!problem) setConfirming(true)
          }}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <AmountInput
              label="Amount (₦)"
              value={amountText}
              onChange={(value) => {
                setAmountText(value)
                setAmountError(undefined)
              }}
              error={amountError}
              aria-describedby="amount-limits"
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="payin-note" className="text-sm leading-5 font-medium text-ink-700">
                Note (optional)
              </label>
              <textarea
                id="payin-note"
                maxLength={NOTE_MAX}
                rows={2}
                value={note}
                onChange={(event) => setNote(event.target.value.slice(0, NOTE_MAX))}
                aria-describedby="note-count"
                className="rounded-[12px] border border-ink-300 px-3 py-2 text-base outline-none focus:border-blue-500"
              />
              <span id="note-count" className="text-xs text-[#667085]">
                {note.length}/{NOTE_MAX}
              </span>
            </div>
          </div>
          <p id="amount-limits" className="text-xs text-[#667085]">
            Between {formatMinorNaira(min)} and {formatMinorNaira(max)}.
          </p>
          <Estimate preview={preview} pending={settledAmount !== null} />
          <Button type="submit" variant="brand" className="h-11 self-start rounded-[12px] px-5">
            Review and start
          </Button>
        </form>
      </Panel>
      {confirming && parsed.ok && (
        <ConfirmPayin review={review} amountMinor={parsed.minor} note={note.trim()} onClose={() => setConfirming(false)} />
      )}
    </div>
  )
}

function Estimate({ preview, pending }: { preview: ReturnType<typeof usePayinPreview>; pending: boolean }) {
  if (!pending) return null
  if (preview.isPending) {
    return (
      <p role="status" className="text-sm text-[#555653]">
        Working out the estimate…
      </p>
    )
  }
  if (preview.isError) return <p className="text-sm text-[#a03d3d]">We couldn&apos;t work out the estimate. {errorMessage(preview.error)}</p>
  const data = preview.data!
  return (
    <section aria-labelledby="estimate-title" aria-live="polite" className="flex flex-col gap-2 rounded-[12px] border border-dashed border-[#c7d7e6] bg-[#f6fafe] p-4">
      <h3 id="estimate-title" className="flex items-center gap-2 text-sm font-medium">
        <StatusBadge tone="info" label="Estimate" /> What the split would do with <MoneyText minor={data.amount_minor} />
      </h3>
      <ul className="flex flex-col gap-1 text-sm">
        {[...data.allocations]
          .sort((a, b) => a.position - b.position)
          .map((allocation) => (
            <li key={allocation.rule_id} className="flex flex-wrap justify-between gap-2">
              <span>
                {allocation.rule_name} ({allocationValueText(allocation.method, allocation.value)})
              </span>
              <span className="flex gap-2">
                <MoneyText minor={allocation.requested_minor} />
                <span className="text-[#555653]">{expectedOutcomeText(allocation)}</span>
              </span>
            </li>
          ))}
      </ul>
      <p className="flex flex-wrap gap-4 text-sm">
        <span>
          Expected allocated: <MoneyText minor={data.expected_allocated_minor} className="font-medium" />
        </span>
        <span>
          Expected remaining: <MoneyText minor={data.expected_remaining_minor} className="font-medium" />
        </span>
      </p>
      {data.note && <p className="text-xs text-[#667085]">{data.note}</p>}
    </section>
  )
}

function ConfirmPayin({ review, amountMinor, note, onClose }: { review: PayinReview; amountMinor: number; note: string; onClose: () => void }) {
  const navigate = useNavigate()
  const environment = useEnvironmentLabel() ?? "test mode"
  const [understood, setUnderstood] = useState(false)
  const [problem, setProblem] = useState<{ message: string; runId?: string; retry?: boolean } | null>(null)
  // One key per intent: this dialog is mounted fresh each time it opens, so its first request gets a
  // new key; a retry reuses it, and a different user, amount or note gets a new one.
  const key = useIdempotencyKey([review.user.id, amountMinor, note])
  const start = useStartPayin()
  const once = useSingleFlight()

  const submit = () =>
    once(async () => {
      setProblem(null)
      try {
        const run = await start.mutateAsync({
          body: { user_id: review.user.id, amount_minor: amountMinor, ...(note ? { note } : {}) },
          key: key.current(),
        })
        key.settle()
        navigate(payinPath(run.id))
      } catch (error) {
        key.settle(error)
        if (isUnconfirmed(error)) setProblem({ message: UNCONFIRMED_START, retry: true })
        else if (isApiError(error) && error.code === "PAYIN_IN_PROGRESS") {
          setProblem({ message: error.message || "A pay-in is already open for this user.", runId: String(error.details?.run_id ?? "") || undefined })
        } else if (isApiError(error) && error.code === "USER_NOT_ELIGIBLE") {
          setProblem({ message: `Not eligible: ${String(error.details?.reason ?? error.message)}` })
        } else if (isApiError(error) && error.code === "PAYINS_DISABLED") {
          setProblem({ message: error.message || "Pay-ins are turned off in this environment." })
        } else setProblem({ message: errorMessage(error) })
      }
    })

  const amount = formatMinorNaira(amountMinor)
  return (
    <Modal width={500} onClose={start.isPending ? () => undefined : onClose}>
      <ModalHeader showIcon={false} title={`Start a test pay-in of ${amount} to ${review.user.full_name}'s salary account?`} description={`Environment: ${environment}`} />
      <div className="flex w-full flex-col gap-4 px-6">
        <label className="flex items-start gap-2 text-sm leading-5">
          <input type="checkbox" className="mt-0.5 size-4" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} />
          I understand this runs the real split for this user in {environment}.
        </label>
        {problem && (
          <div role="alert" className="flex flex-col gap-1 rounded-[12px] bg-[#fdf2f2] px-4 py-3 text-sm text-[#a03d3d]">
            <p>{problem.message}</p>
            {problem.runId && (
              <Link to={payinPath(problem.runId)} className="font-medium underline">
                Open the run in progress
              </Link>
            )}
            {problem.retry && (
              <Link to="/admin/payins" className="font-medium underline">
                Check the pay-ins list
              </Link>
            )}
          </div>
        )}
      </div>
      <ModalActions className="flex-col sm:flex-row">
        <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose} disabled={start.isPending}>
          Cancel
        </Button>
        <Button type="button" variant="brand" size="xl" className="sm:flex-1" disabled={!understood || start.isPending} onClick={() => void submit()}>
          {start.isPending ? "Starting…" : problem?.retry ? "Retry" : "Start pay-in"}
        </Button>
      </ModalActions>
    </Modal>
  )
}
