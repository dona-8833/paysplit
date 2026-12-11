import { useId, useState, type ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import { Link } from "react-router"
import { cn } from "cn"

import { ErrorReference } from "@/components/common/ErrorReference"
import { MoneyText } from "@/components/common/MoneyText"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { allocationValueText } from "@/features/split-rules/format"
import { executionPath, transactionPath } from "@/features/splits/format"
import { formatDate, formatDateTime, formatMinorNaira, formatPayCycle } from "@/lib/format"

import { useTransactionTrace, type TraceSource } from "../hooks"
import { statusPresentation, triggerLabel, typeLabel } from "../labels"
import type { TransactionTrace } from "../types"

/**
 * FR-27 "How this happened": salary payment → split → rule as it was → transfer attempts → ledger.
 * Closed by default and fetched only when opened. Every amount comes from the API as sent.
 */
export function TraceSection({
  transactionId,
  timeZone,
  source,
  defaultOpen = false,
}: {
  transactionId: string
  timeZone: string
  /** The admin console passes its own endpoint and links; the customer's are the default. */
  source?: TraceSource
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()
  const trace = useTransactionTrace(transactionId, open, source)
  const links = {
    execution: source?.executionPath ?? executionPath,
    transaction: source?.transactionPath ?? transactionPath,
  }

  return (
    <section className="rounded-[24px] border border-[#e4e4e4] bg-[#fff] font-inter">
      <h2 className="text-lg leading-[22px] text-[#171918]">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
          className="flex w-full items-center justify-between gap-3 rounded-[24px] p-6 text-left hover:bg-[#fafafa]"
        >
          How this happened
          <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 text-[#555653] transition-transform", open && "rotate-180")} />
        </button>
      </h2>
      <div id={panelId} hidden={!open} className="px-6 pb-6">
        {open &&
          (trace.isPending ? (
            <SectionSkeleton label="Loading how this happened" lines={4} className="p-0" />
          ) : trace.isError ? (
            <div className="flex flex-col gap-1">
              <SectionError what="how this happened" onRetry={() => void trace.refetch()} className="p-0" />
              <ErrorReference error={trace.error} />
            </div>
          ) : (
            <TraceSteps trace={trace.data} timeZone={timeZone} links={links} />
          ))}
      </div>
    </section>
  )
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="relative flex flex-col gap-1.5 text-sm leading-5">
      <span aria-hidden="true" className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-[#fff] bg-[#c9ccd1]" />
      <h3 className="font-medium text-[#171918]">{title}</h3>
      <div className="flex flex-col gap-1.5 text-[#555653]">{children}</div>
    </li>
  )
}

type TraceLinks = { execution: (id: string) => string; transaction: (id: string) => string | null }

function TraceSteps({ trace, timeZone, links }: { trace: TransactionTrace; timeZone: string; links: TraceLinks }) {
  const { salary_payments: payments, execution, allocation, rule, payout, ledger, related_transaction: related } = trace
  const fed = trace.executions_fed
  const empty = !payments.length && !execution && !rule && !payout?.attempts.length && !ledger.length && !fed.length && !related

  if (empty) return <p className="text-sm leading-5 text-[#555653]">There's nothing more to show for this transaction.</p>

  return (
    <ol className="ml-2 flex flex-col gap-5 border-l border-[#e4e4e4] pl-4">
      {payments.length > 0 && (
        <Step title={payments.length > 1 ? "Salary payments it came from" : "Salary payment it came from"}>
          <ul className="flex flex-col gap-1.5">
            {payments.map((payment) => (
              <li key={payment.id} className="flex flex-col">
                <span className="text-[#171918]">
                  <MoneyText minor={payment.amount_minor} /> received
                  {payment.confirmed_at && <> {formatDate(payment.confirmed_at, { timeZone })}</>}
                  {payment.pay_cycle && <> · {formatPayCycle(payment.pay_cycle)} pay cycle</>}
                </span>
                <span className="font-mono text-xs">{payment.reference}</span>
              </li>
            ))}
          </ul>
        </Step>
      )}

      {execution && (
        <Step title="The split">
          <p>
            <Link to={links.execution(execution.id)} className="font-mono text-blue-500 hover:underline">
              {execution.reference}
            </Link>{" "}
            · {triggerLabel(execution.trigger)} · {formatDateTime(execution.executed_at, { timeZone })}
            {execution.pay_cycle && <> · {formatPayCycle(execution.pay_cycle)}</>}
          </p>
          {allocation && (
            <p>
              Step {allocation.position}: <MoneyText minor={allocation.requested_minor} /> asked for,{" "}
              <MoneyText minor={allocation.actual_minor} /> moved ({statusPresentation(allocation.status, false, "allocation").label.toLowerCase()})
              {allocation.reason_message && <>. {allocation.reason_message}</>}
            </p>
          )}
        </Step>
      )}

      {rule && (
        <Step title="The rule, as it was then">
          <p>
            <span className="text-[#171918]">{rule.name}</span> · {allocationValueText(rule.method, rule.value)} · priority {rule.priority}
          </p>
          {rule.deleted && <p>This rule has since been deleted.</p>}
        </Step>
      )}

      {payout && payout.attempts.length > 0 && (
        <Step title="Transfer attempts">
          <ol className="flex flex-col gap-1">
            {payout.attempts.map((attempt) => (
              <li key={`${attempt.attempt}-${attempt.kind}-${attempt.at}`} className="flex flex-col">
                <span className="text-[#171918]">{attempt.label}</span>
                <time dateTime={attempt.at} className="text-xs">
                  {formatDateTime(attempt.at, { timeZone })}
                </time>
              </li>
            ))}
          </ol>
          {payout.reference && <p className="font-mono text-xs">Bank reference {payout.reference}</p>}
        </Step>
      )}

      {fed.length > 0 && (
        <Step title={fed.length > 1 ? "Splits this salary fed" : "Split this salary fed"}>
          <ul className="flex flex-col gap-1">
            {fed.map((item) => (
              <li key={item.id}>
                <Link to={links.execution(item.id)} className="font-mono text-blue-500 hover:underline">
                  {item.reference}
                </Link>{" "}
                · {statusPresentation(item.status, false, "execution").label}
              </li>
            ))}
          </ul>
        </Step>
      )}

      {ledger.length > 0 && (
        <Step title="In the ledger">
          <ul className="flex flex-col gap-1.5">
            {ledger.map((line, index) => (
              <li key={`${line.journal_kind}-${line.posted_at}-${index}`} className="flex flex-col">
                <span className="text-[#171918]">
                  {formatMinorNaira(line.amount_minor)} moved from {line.from_label} to {line.to_label}
                </span>
                <span className="text-xs">
                  {line.label} · {formatDateTime(line.posted_at, { timeZone })}
                </span>
              </li>
            ))}
          </ul>
        </Step>
      )}

      {related && (
        <Step title="Related record">
          <p>
            {links.transaction(related.id) ? (
              <Link to={links.transaction(related.id)!} className="font-mono text-blue-500 hover:underline">
                {related.reference}
              </Link>
            ) : (
              <span className="font-mono">{related.reference}</span>
            )}{" "}
            · {typeLabel(related.type)} · {statusPresentation(related.status).label}
          </p>
        </Step>
      )}
    </ol>
  )
}
