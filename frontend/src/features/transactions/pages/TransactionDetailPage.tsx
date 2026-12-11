import type { ReactNode } from "react"
import { Link, useParams } from "react-router"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { CategoryTag } from "@/components/common/CategoryTag"
import { CopyButton } from "@/components/common/CopyButton"
import { ErrorReference } from "@/components/common/ErrorReference"
import { MoneyText } from "@/components/common/MoneyText"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { useTimeZone } from "@/features/onboarding/hooks"
import { executionPath, receiptPath, transactionPath, TRIGGER_LABELS } from "@/features/splits/format"
import { isNotFound } from "@/lib/errors"
import { formatDateTime } from "@/lib/format"
import { maskAccount } from "@/lib/mask"

import { TraceSection } from "../components/TraceSection"
import { MutedTag, TestTag, TransactionAmount, TransactionStatus } from "../components/TransactionBits"
import { isSettling, useTransaction } from "../hooks"
import { categoryLabel, isWaitingOnBank, RECEIPT_UNAVAILABLE, statusPresentation, typeLabel, UNCERTAIN_HINT } from "../labels"
import { routeFor } from "../links"
import type { TransactionDetail, TransactionSource } from "../types"

/** Default explanation when the server sends no status_detail. Uncertain is never worded as failure. */
function statusMessage(detail: TransactionDetail) {
  if (detail.status_detail?.message) return detail.status_detail.message
  if (isWaitingOnBank(detail)) return UNCERTAIN_HINT
  switch (detail.display_status) {
    case "pending":
      return "This transaction is being processed."
    case "failed":
      return "This transaction didn't go through."
    case "reversed":
      return "This transaction was reversed and the money returned."
    default:
      return null
  }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t border-[#efefef] py-3 sm:flex-row sm:gap-6">
      <dt className="w-[200px] shrink-0 text-sm leading-5 text-[#555653]">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-2 text-sm leading-5 text-[#171918]">{children}</dd>
    </div>
  )
}

function Party({ party }: { party: TransactionSource }) {
  const to = routeFor(party.kind, party.id)
  return (
    <>
      {to ? (
        <Link to={to} className="text-blue-500 hover:underline">
          {party.label}
        </Link>
      ) : (
        <span>{party.label}</span>
      )}
      {party.masked_account && <span className="font-mono text-xs text-[#555653]">{maskAccount(party.masked_account)}</span>}
    </>
  )
}

/** FR-23: one transaction, with its fee, total, parties, split and timeline. Times are WAT. */
export function TransactionDetailPage() {
  const { transactionId } = useParams()
  const query = useTransaction(transactionId)
  const timeZone = useTimeZone() ?? "Africa/Lagos"
  const detail = query.data

  const header = (
    <PageHeader
      title="Transaction details"
      breadcrumbs={[
        { label: "Dashboard", to: "/dashboard" },
        { label: "Transactions", to: "/transactions" },
        { label: detail?.reference ?? "Details" },
      ]}
    />
  )

  if (query.isPending) {
    return (
      <div className="flex w-full max-w-[1440px] flex-col">
        {header}
        <div role="status" aria-label="Loading transaction" className="mx-4 h-[320px] animate-pulse rounded-[24px] bg-[#f4f4f4] md:mx-9" />
      </div>
    )
  }

  if (query.isError || !detail) {
    return (
      <div className="flex w-full max-w-[1440px] flex-col">
        {header}
        {isNotFound(query.error) ? (
          <ResourceNotFound backTo="/transactions" backLabel="Back to transactions" className="mx-4 md:mx-9" />
        ) : (
          <div role="alert" className="mx-4 flex flex-col items-start gap-3 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-6 md:mx-9">
            <p className="text-base text-[#171918]">We couldn&apos;t load this transaction.</p>
            <ErrorReference error={query.error} />
            <Button type="button" variant="light-outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        )}
      </div>
    )
  }

  const badge = statusPresentation(detail.display_status, detail.is_uncertain)
  const message = statusMessage(detail)
  const nextStep = detail.status_detail?.next_step
  const { destination, source, split, salary_payment: payment, related_transaction: related } = detail

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      {header}
      <div className="flex flex-col gap-5 px-4 pb-10 md:px-9">
        <section aria-labelledby="tx-amount" className="flex flex-col gap-3 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter">
          <p className="text-sm text-[#555653]">
            {typeLabel(detail.type, detail.type_label)} · {detail.description}
          </p>
          <h2 id="tx-amount" className="flex flex-wrap items-center gap-3 text-[32px] leading-[39px] font-semibold">
            <TransactionAmount minor={detail.amount_minor} direction={detail.direction} status={detail.display_status} isUncertain={detail.is_uncertain} />
            <TransactionStatus item={detail} />
            {detail.is_test && <TestTag />}
          </h2>
          {(message || nextStep) && (
            <div aria-live="polite" className="flex flex-col gap-1 text-sm leading-5 text-[#171918]">
              {message && <p>{message}</p>}
              {nextStep && <p className="text-[#555653]">Next step: {nextStep}</p>}
              {isSettling(detail) && <p className="text-xs text-[#555653]">This page updates on its own while we wait.</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            {detail.receipt_available ? (
              <Link
                to={receiptPath(detail.id)}
                className="flex h-10 items-center rounded-[10px] bg-blue-500 px-4 text-sm text-[#fff] hover:bg-blue-600"
              >
                View receipt
              </Link>
            ) : (
              <p className="text-sm text-[#555653]">{RECEIPT_UNAVAILABLE}</p>
            )}
          </div>
        </section>

        <section aria-labelledby="tx-fields" className="rounded-[24px] border border-[#e4e4e4] bg-[#fff] px-6 pt-4 pb-2 font-inter">
          <h2 id="tx-fields" className="pb-2 text-lg leading-[22px] text-[#171918]">
            Details
          </h2>
          <dl>
            <Field label="Reference">
              <span className="font-mono">{detail.reference}</span>
              <CopyButton value={detail.reference} label="reference" icon="/images/destinations/copy.svg" />
            </Field>
            <Field label="Type">{typeLabel(detail.type, detail.type_label)}</Field>
            <Field label="Status">
              {badge.label}
              {detail.status_detail?.label && detail.status_detail.label !== badge.label && (
                <span className="text-[#555653]">({detail.status_detail.label})</span>
              )}
            </Field>
            <Field label="Date and time">{formatDateTime(detail.created_at, { timeZone, withZone: true })}</Field>
            {detail.completed_at && <Field label="Completed">{formatDateTime(detail.completed_at, { timeZone, withZone: true })}</Field>}
            <Field label="From">{source ? <Party party={source} /> : (detail.source_label ?? "—")}</Field>
            <Field label="To">
              {destination ? (
                <>
                  <Party party={destination} />
                  {destination.bank_name && <span className="text-[#555653]">{destination.bank_name}</span>}
                  {destination.category && <CategoryTag>{categoryLabel(destination.category)}</CategoryTag>}
                  {destination.archived && <MutedTag>Archived</MutedTag>}
                </>
              ) : (
                <>
                  {detail.destination_label ?? "—"}
                  {detail.category && <CategoryTag>{categoryLabel(detail.category)}</CategoryTag>}
                </>
              )}
            </Field>
            <Field label="Amount">
              <MoneyText minor={detail.amount_minor} />
            </Field>
            <Field label="Fee">
              <MoneyText minor={detail.fee_minor} />
            </Field>
            <Field label="Total">
              <MoneyText minor={detail.total_minor} className="font-semibold" />
            </Field>
            {detail.provider_reference && (
              <Field label="Bank reference">
                <span className="font-mono">{detail.provider_reference}</span>
                <CopyButton value={detail.provider_reference} label="bank reference" icon="/images/destinations/copy.svg" />
              </Field>
            )}
            {split && (
              <Field label="Split">
                <Link to={executionPath(split.execution_id)} className="text-blue-500 hover:underline">
                  {split.execution_reference}
                </Link>
                <span className="text-[#555653]">{TRIGGER_LABELS[split.trigger as keyof typeof TRIGGER_LABELS] ?? split.trigger}</span>
              </Field>
            )}
            {split?.rule_name && (
              <Field label="Rule">
                {split.rule_id && !split.rule_deleted ? (
                  <Link to={routeFor("rule", split.rule_id)!} className="text-blue-500 hover:underline">
                    {split.rule_name}
                  </Link>
                ) : (
                  <span>{split.rule_name}</span>
                )}
                {split.rule_deleted && <MutedTag>Rule deleted</MutedTag>}
              </Field>
            )}
            {payment && (
              <>
                <Field label="Sender">{payment.sender_name ?? "—"}</Field>
                <Field label="Narration">{payment.narration ?? "—"}</Field>
              </>
            )}
            {related && (
              <Field label="Related transaction">
                <Link to={transactionPath(related.id)} className="text-blue-500 hover:underline">
                  {related.reference}
                </Link>
                <span className="text-[#555653]">{typeLabel(related.type)}</span>
              </Field>
            )}
          </dl>
        </section>

        {detail.timeline.length > 0 && (
          <section aria-labelledby="tx-timeline" className="rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter">
            <h2 id="tx-timeline" className="pb-3 text-lg leading-[22px] text-[#171918]">
              Timeline (WAT)
            </h2>
            <ol className="flex flex-col gap-3 border-l border-[#e4e4e4] pl-4">
              {detail.timeline.map((event) => (
                <li key={`${event.at}-${event.label}`} className="flex flex-col text-sm leading-5">
                  <span className="text-[#171918]">{event.label}</span>
                  <time dateTime={event.at} className="text-xs text-[#555653]">
                    {formatDateTime(event.at, { timeZone })}
                  </time>
                </li>
              ))}
            </ol>
          </section>
        )}

        <TraceSection transactionId={detail.id} timeZone={timeZone} />
      </div>
    </div>
  )
}
