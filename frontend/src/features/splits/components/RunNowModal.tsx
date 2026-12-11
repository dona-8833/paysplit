import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router"

import { MoneyText } from "@/components/common/MoneyText"
import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { FormError } from "@/features/destinations/components/FormError"
import { newIdempotencyKey } from "@/features/onboarding/hooks"
import { destinationText } from "@/features/split-rules/format"
import { isApiError } from "@/lib/api-client"

import { allocationBadge, executionBadge, executionPath, expectedOutcomeText, skippedText } from "../format"
import { useRunNow, useRunNowPreview } from "../hooks"
import type { AllocationStatus, ExecutionAllocation, ExecutionDetail, RunNowPreview } from "../types"

type RunNowModalProps = { open: boolean; onClose: () => void }

const STALE_CODES = ["PREVIEW_STALE", "PREVIEW_EXPIRED"]

/** FR-18 Run Now: review the server's preview, confirm once, then see what happened. */
export function RunNowModal({ open, onClose }: RunNowModalProps) {
  return open ? <RunNow onClose={onClose} /> : null
}

function Row({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-t border-[#eef0f2] py-3 first:border-t-0">
      <dt className="text-sm leading-5 text-ink-600">{label}</dt>
      <dd className={strong ? "text-right text-base leading-6 font-semibold text-ink-900" : "text-right text-sm leading-5 text-ink-900"}>
        {children}
      </dd>
    </div>
  )
}

function RunNow({ onClose }: { onClose: () => void }) {
  const preview = useRunNowPreview(true)
  const run = useRunNow()
  const [result, setResult] = useState<ExecutionDetail | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  /** One key per reviewed preview: retries of the same confirmation resend it; a new preview gets a new one. */
  const key = useRef<{ token: string; value: string } | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (result) headingRef.current?.focus()
  }, [result])

  function keyFor(token: string) {
    if (key.current?.token !== token) key.current = { token, value: newIdempotencyKey() }
    return key.current.value
  }

  async function confirm() {
    const data = preview.data
    if (!data || run.isPending) return
    setError(null)
    setNotice(null)
    try {
      setResult(await run.mutateAsync({ previewToken: data.preview_token, idempotencyKey: keyFor(data.preview_token) }))
    } catch (caught) {
      if (isApiError(caught) && STALE_CODES.includes(caught.code)) {
        setNotice("Something changed. Please review again.")
        await preview.refetch()
        return
      }
      setError(caught)
    }
  }

  return (
    <Modal width={680} onClose={onClose}>
      <TextureHeader
        title={result ? "Split result" : "Run split now"}
        description={result ? undefined : "Split the salary that hasn't been split yet, using your active rules."}
        showClose
      />
      {result ? (
        <Result execution={result} headingRef={headingRef} onClose={onClose} />
      ) : (
        <div className="flex w-full flex-col">
          <div className="flex w-full flex-col gap-4 px-6 pt-5">
            {notice && (
              <p role="status" className="rounded-[12px] bg-[#fff6e5] px-4 py-3 text-sm leading-5 text-[#8a5a12]">
                {notice}
              </p>
            )}
            {preview.isPending || (preview.isFetching && !preview.data) ? (
              <p role="status" className="text-sm leading-5 text-ink-600">
                Working out your split…
              </p>
            ) : preview.isError ? (
              <PreviewError error={preview.error} onRetry={() => preview.refetch()} />
            ) : (
              <Review preview={preview.data} refreshing={preview.isFetching} />
            )}
            <FormError error={error} />
          </div>
          <ModalActions divider="medium" className="flex-col sm:flex-row">
            <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
              Cancel
            </Button>
            {preview.data && !preview.isError && (
              <Button
                type="button"
                variant="brand"
                size="xl"
                className="sm:flex-1"
                disabled={run.isPending || preview.isFetching}
                onClick={confirm}
              >
                {run.isPending ? "Splitting…" : "Confirm and split"}
              </Button>
            )}
          </ModalActions>
        </div>
      )}
    </Modal>
  )
}

function PreviewError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isApiError(error) && error.code === "NO_UNALLOCATED_FUNDS") {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-base leading-6 font-medium text-ink-900">No new salary to split</p>
        <p className="text-sm leading-5 text-ink-600">Your salary has already been split. New salary payments will show here.</p>
      </div>
    )
  }
  return (
    <FormError error={error}>
      <Button type="button" variant="light-outline" className="self-start" onClick={onRetry}>
        Try again
      </Button>
    </FormError>
  )
}

function Review({ preview, refreshing }: { preview: RunNowPreview; refreshing: boolean }) {
  return (
    <>
      <h3 className="font-dm-sans text-lg leading-7 font-medium text-ink-900">Review your split</h3>
      <dl className="flex flex-col rounded-[14px] border border-[#eef0f2] px-4">
        <Row label="Salary not split yet" strong>
          <MoneyText minor={preview.available_minor} />
        </Row>
        {preview.source_payments.length > 1 && (
          <Row label="From">{preview.source_payments.length} salary payments</Row>
        )}
      </dl>
      <div aria-busy={refreshing}>
        <h4 className="pb-2 text-sm leading-5 font-medium text-ink-700">Your rules, in the order they run</h4>
        {preview.allocations.length === 0 ? (
          <p className="text-sm leading-5 text-ink-600">You have no active rules, so nothing would move.</p>
        ) : (
          <ol className="flex flex-col rounded-[14px] border border-[#eef0f2]">
            {preview.allocations.map((allocation) => (
              <li
                key={allocation.rule_id}
                className="flex items-start justify-between gap-4 border-t border-[#eef0f2] px-4 py-3 first:border-t-0"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm leading-5 text-ink-900">
                    {allocation.position}. {allocation.rule_name}
                  </span>
                  <span className="truncate text-xs leading-4 text-ink-600">{destinationText(allocation.destination)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 text-right">
                  <MoneyText minor={allocation.requested_minor} className="text-sm leading-5 font-medium text-ink-900" />
                  <span className={allocation.expected_outcome === "skip" ? "text-xs leading-4 text-[#8a5a12]" : "text-xs leading-4 text-ink-600"}>
                    {expectedOutcomeText(allocation)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <dl className="flex flex-col rounded-[14px] bg-[#f9f9f9] px-4">
        <Row label="Expected to move" strong>
          <MoneyText minor={preview.expected_allocated_minor} />
        </Row>
        <Row label="Stays in your salary account">
          <MoneyText minor={preview.expected_remaining_minor} />
        </Row>
      </dl>
    </>
  )
}

const GROUPS: { status: AllocationStatus; title: string }[] = [
  { status: "successful", title: "Done" },
  { status: "pending", title: "Still processing" },
  { status: "failed", title: "Failed" },
  { status: "skipped", title: "Skipped" },
]

function Result({ execution, headingRef, onClose }: { execution: ExecutionDetail; headingRef: React.RefObject<HTMLHeadingElement | null>; onClose: () => void }) {
  const badge = executionBadge(execution.status)
  const byStatus = (status: AllocationStatus) => execution.allocations.filter((allocation) => allocation.status === status)
  return (
    <div className="flex w-full flex-col">
      <div aria-live="polite" className="flex w-full flex-col gap-4 px-6 pt-5">
        <h3 ref={headingRef} tabIndex={-1} className="flex flex-wrap items-center gap-2 font-dm-sans text-lg leading-7 font-medium text-ink-900 outline-none">
          Split {badge.label.toLowerCase()}
          <StatusBadge tone={badge.tone} label={badge.label} />
        </h3>
        {execution.status === "pending" || execution.status === "processing" ? (
          <p className="text-sm leading-5 text-ink-600">Some transfers are still processing. The split details update as they finish.</p>
        ) : null}
        {GROUPS.map(({ status, title }) => {
          const items = byStatus(status)
          if (items.length === 0) return null
          return (
            <section key={status} aria-label={title} className="flex flex-col gap-2">
              <h4 className="text-sm leading-5 font-medium text-ink-700">
                {title} ({items.length})
              </h4>
              <ul className="flex flex-col rounded-[14px] border border-[#eef0f2]">
                {items.map((allocation) => (
                  <ResultLine key={allocation.id} allocation={allocation} />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
      <ModalActions divider="medium" className="flex-col sm:flex-row">
        <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
          Close
        </Button>
        <Button asChild variant="brand" size="xl" className="sm:flex-1">
          <Link to={executionPath(execution.id)} onClick={onClose}>
            View split details
          </Link>
        </Button>
      </ModalActions>
    </div>
  )
}

function ResultLine({ allocation }: { allocation: ExecutionAllocation }) {
  const badge = allocationBadge(allocation.status)
  return (
    <li className="flex items-start justify-between gap-4 border-t border-[#eef0f2] px-4 py-3 first:border-t-0">
      <span className="flex min-w-0 flex-col">
        <span className="text-sm leading-5 text-ink-900">{allocation.rule_name}</span>
        <span className="truncate text-xs leading-4 text-ink-600">{destinationText(allocation.destination)}</span>
        {allocation.status === "skipped" && <span className="text-xs leading-4 text-ink-600">{skippedText(allocation)}</span>}
        {allocation.status === "failed" && allocation.reason_message && (
          <span className="text-xs leading-4 text-[#a03d3d]">{allocation.reason_message}</span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <MoneyText minor={allocation.status === "skipped" ? allocation.requested_minor : allocation.actual_minor} className="text-sm leading-5 font-medium" />
        <StatusBadge tone={badge.tone} label={badge.label} />
      </span>
    </li>
  )
}
