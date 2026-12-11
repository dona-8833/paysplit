import { Link, useParams } from "react-router"

import { CopyButton } from "@/components/common/CopyButton"
import { MaskedField } from "@/components/common/MaskedField"
import { MoneyText } from "@/components/common/MoneyText"
import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { StatusBadge } from "@/components/common/StatusBadge"
import { SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { AllocationsTable } from "@/features/splits/components/AllocationsTable"
import { executionPresentation } from "@/features/splits/format"
import { triggerLabel } from "@/features/transactions/labels"
import { isNotFound } from "@/lib/errors"
import { formatPayCycle } from "@/lib/format"

import { AdminPageHeader, DetailList, InlineError, Panel, TestPayinTag, TestTag, Timeline } from "../../components/AdminUi"
import { RequirePermission } from "../../components/IfPermitted"
import { PaymentStatusBadge, SplitStateBadge } from "../../components/StatusBits"
import { humanize, watDateTime } from "../../lib/format"
import { executionPath, payinPath, userPath } from "../../lib/paths"
import { useSalaryPayment } from "../hooks"

export function SalaryPaymentDetailPage() {
  return (
    <RequirePermission permission="salary_payments_read">
      <SalaryPaymentDetail />
    </RequirePermission>
  )
}

function SalaryPaymentDetail() {
  const { paymentId = "" } = useParams()
  const payment = useSalaryPayment(paymentId)
  const crumbs = [{ label: "Salary payments", to: "/admin/salary-payments" }, { label: payment.data?.reference ?? "Payment" }]

  if (payment.isError) {
    return (
      <div className="flex w-full max-w-[1280px] flex-col">
        <AdminPageHeader title="Salary payment" breadcrumbs={crumbs} />
        {isNotFound(payment.error) ? (
          <ResourceNotFound backTo="/admin/salary-payments" backLabel="Back to salary payments" />
        ) : (
          <InlineError what="this salary payment" error={payment.error} onRetry={() => void payment.refetch()} />
        )}
      </div>
    )
  }
  if (!payment.data) return <SectionSkeleton label="Loading salary payment" lines={6} />
  const data = payment.data
  const split = data.split

  return (
    <div className="flex w-full max-w-[1280px] flex-col gap-5">
      <AdminPageHeader
        title={<span className="flex flex-wrap items-center gap-2">Salary payment <MoneyText minor={data.amount_minor} /></span>}
        metaTitle="Salary payment"
        breadcrumbs={crumbs}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Link to={userPath(data.user.id)} className="hover:underline">
              {data.user.full_name}
            </Link>
            <PaymentStatusBadge status={data.status} label={data.status_label} />
            <SplitStateBadge state={data.split_state} label={data.split_state_label} />
            {data.origin === "admin_test_payin" && <TestPayinTag />}
            {data.is_test && <TestTag />}
          </span>
        }
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel id="payment-section" title="Payment">
          <DetailList
            items={[
              ["Amount", <MoneyText minor={data.amount_minor} />],
              ["Reference", <span className="font-mono text-xs">{data.reference ?? "—"}</span>],
              ["Received", watDateTime(data.received_at)],
              ["Confirmed", watDateTime(data.confirmed_at)],
              ["Pay cycle", data.pay_cycle ? formatPayCycle(data.pay_cycle) : "—"],
              ["Origin", data.origin_label],
              ["Sender", data.sender_name ?? "—"],
              ["Sender account", data.sender_account_masked ? <MaskedField label="Account" value={data.sender_account_masked} /> : "—"],
              ["Narration", data.narration ?? "—"],
              [
                "Salary account",
                <span className="flex items-center gap-2">
                  <MaskedField label="Account" value={data.salary_account.account_number_masked} /> {data.salary_account.bank_name}
                  {data.salary_account.is_test && <TestTag />}
                </span>,
              ],
            ]}
          />
        </Panel>
        <Panel id="provider-section" title="Provider">
          <DetailList
            items={[
              ["Provider", humanize(data.provider)],
              [
                "Provider reference",
                <span className="flex items-center gap-1">
                  <span className="font-mono text-xs break-all">{data.provider_reference}</span>
                  <CopyButton value={data.provider_reference} label="provider reference" className="p-0" />
                </span>,
              ],
              ["Webhook received", data.webhook ? `${watDateTime(data.webhook.received_at)} · ${data.webhook.event_type}` : "No webhook"],
              ["Webhook verified", data.webhook?.verified_at ? watDateTime(data.webhook.verified_at) : "—"],
              [
                "Verification",
                data.verification ? (
                  <span>
                    {humanize(data.verification.status_raw)} · <MoneyText minor={data.verification.verified_amount_minor} />
                    {data.verification.paid_at ? ` · paid ${watDateTime(data.verification.paid_at)}` : ""}
                  </span>
                ) : (
                  "Not verified yet"
                ),
              ],
            ]}
          />
        </Panel>
        <Panel id="ledger-section" title="Ledger">
          <DetailList
            items={[
              ["Transaction", data.transaction ? <span className="font-mono text-xs">{data.transaction.reference}</span> : "None yet"],
              ["Journal", data.journal ? <span className="font-mono text-xs">{data.journal.reference ?? data.journal.id}</span> : "None yet"],
            ]}
          />
        </Panel>
        <Panel id="payin-section" title="Pay-in run">
          {data.payin_run ? (
            <p className="text-sm">
              <Link to={payinPath(data.payin_run.id)} className="font-mono text-blue-600 hover:underline">
                {data.payin_run.reference}
              </Link>{" "}
              · started by {data.payin_run.admin_name}
            </p>
          ) : (
            <p className="text-sm text-[#555653]">This payment didn&apos;t come from an admin test pay-in.</p>
          )}
        </Panel>
      </div>
      <section aria-labelledby="split-section" className="flex flex-col gap-3 rounded-[20px] border border-[#e4e4e4] bg-[#fff] pb-2">
        <h2 id="split-section" className="px-4 pt-4 text-lg leading-[22px] font-medium">
          Split
        </h2>
        {split ? (
          <>
            <p className="flex flex-wrap items-center gap-2 px-4 text-sm">
              <Link to={executionPath(data.user.id, split.execution.id)} className="font-mono text-blue-600 hover:underline">
                {split.execution.reference}
              </Link>
              · {triggerLabel(split.execution.trigger)} · {watDateTime(split.execution.executed_at)}
              <StatusBadge {...executionPresentation(split.execution.status)} />
            </p>
            <AllocationsTable labelledBy="split-section" allocations={split.allocations} renderTransaction={(transaction) => <span className="font-mono text-xs">{transaction.reference}</span>} />
          </>
        ) : (
          <p className="px-4 pb-2 text-sm text-[#555653]">{data.skipped_message ?? data.auto_split_skipped_reason ?? "Not split yet."}</p>
        )}
      </section>
      <Timeline events={data.timeline} />
    </div>
  )
}
