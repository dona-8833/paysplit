import { useState, type ReactNode } from "react"
import { Link, useParams } from "react-router"

import { ResourceNotFound } from "@/components/common/ResourceNotFound"
import { MoneyText } from "@/components/common/MoneyText"
import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { transactionPath } from "@/features/splits/format"
import { isApiError } from "@/lib/api-client"
import { isNotFound } from "@/lib/errors"
import { formatDateTime } from "@/lib/format"
import { maskAccount } from "@/lib/mask"

import { receiptPdfPath } from "../api"
import { fetchFile, saveFile } from "../download"
import { useReceipt } from "../hooks"
import { RECEIPT_UNAVAILABLE } from "../labels"
import type { ReceiptData } from "../types"

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 border-t border-dashed border-[#e4e4e4] py-3 text-sm leading-5">
      <dt className="text-[#555653]">{label}</dt>
      <dd className="text-right text-[#171918]">{children}</dd>
    </div>
  )
}

type Notice = { tone: "info" | "error"; text: string }

/** Download, Share (files where the browser can, else a download) and Print for one receipt. */
function ReceiptActions({ transactionId, receipt }: { transactionId: string; receipt: ReceiptData }) {
  const [busy, setBusy] = useState<"download" | "share" | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const fallbackName = `paysplit-receipt-${receipt.reference}.pdf`

  async function run(kind: "download" | "share") {
    setBusy(kind)
    setNotice(null)
    try {
      const file = await fetchFile(receiptPdfPath(transactionId), fallbackName)
      if (kind === "share") {
        const shared = new File([file.blob], file.filename, { type: file.blob.type || "application/pdf" })
        if (typeof navigator.canShare === "function" && navigator.canShare({ files: [shared] })) {
          try {
            await navigator.share({ files: [shared], title: receipt.title })
            setNotice({ tone: "info", text: "Receipt shared." })
            return
          } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") return
          }
        }
        saveFile(file)
        setNotice({ tone: "info", text: "Saved. You can share the file from your downloads." })
        return
      }
      saveFile(file)
      setNotice({ tone: "info", text: "Receipt downloaded." })
    } catch (error) {
      setNotice({
        tone: "error",
        text: isApiError(error) && error.code === "RECEIPT_NOT_AVAILABLE" ? RECEIPT_UNAVAILABLE : "We couldn't get the receipt PDF. Try again.",
      })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div data-print-hide className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="brand" size="xl" className="w-auto" disabled={busy !== null} onClick={() => void run("download")}>
          {busy === "download" ? "Downloading…" : "Download PDF"}
        </Button>
        <Button type="button" variant="light-outline" size="xl" className="w-auto" disabled={busy !== null} onClick={() => void run("share")}>
          {busy === "share" ? "Preparing…" : "Share"}
        </Button>
        <Button type="button" variant="light-outline" size="xl" className="w-auto" onClick={() => window.print()}>
          Print
        </Button>
      </div>
      <p role="status" aria-live="polite" className={notice?.tone === "error" ? "text-sm text-destructive" : "text-sm text-ink-600"}>
        {notice?.text ?? ""}
      </p>
    </div>
  )
}

/** FR-23: a printable receipt for a successful transaction. Times are WAT. */
export function ReceiptPage() {
  const { transactionId = "" } = useParams()
  const query = useReceipt(transactionId)
  const receipt = query.data

  const header = (
    <PageHeader
      title="Receipt"
      breadcrumbs={[
        { label: "Transactions", to: "/transactions" },
        { label: receipt?.reference ?? "Transaction", to: transactionPath(transactionId) },
        { label: "Receipt" },
      ]}
    />
  )

  if (query.isPending) {
    return (
      <div className="flex w-full max-w-[1440px] flex-col">
        {header}
        <div role="status" aria-label="Loading receipt" className="mx-auto h-[480px] w-full max-w-[560px] animate-pulse rounded-[24px] bg-[#f4f4f4]" />
      </div>
    )
  }

  if (isNotFound(query.error)) {
    return (
      <div className="flex w-full max-w-[1440px] flex-col">
        {header}
        <ResourceNotFound backTo="/transactions" backLabel="Back to transactions" className="mx-4 md:mx-9" />
      </div>
    )
  }

  if (query.isError || !receipt) {
    const unavailable = isApiError(query.error) && query.error.code === "RECEIPT_NOT_AVAILABLE"
    return (
      <div className="flex w-full max-w-[1440px] flex-col">
        {header}
        <div role="alert" className="mx-4 flex flex-col items-start gap-3 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter md:mx-9">
          <p className="text-base text-[#171918]">
            {unavailable ? "This receipt isn't available yet." : "We couldn't load this receipt."}
          </p>
          {unavailable && <p className="text-sm text-[#555653]">{query.error?.message || RECEIPT_UNAVAILABLE}</p>}
          <div className="flex gap-4">
            <Link to={transactionPath(transactionId)} className="text-sm text-blue-500 hover:underline">
              Back to transaction details
            </Link>
            {!unavailable && (
              <button type="button" onClick={() => void query.refetch()} className="text-sm text-blue-500 hover:underline">
                Try again
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      {header}
      <div className="flex flex-col items-center gap-5 px-4 pb-10">
        <article
          data-print-area
          aria-labelledby="receipt-title"
          className="relative w-full max-w-[560px] overflow-hidden rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-6 font-inter shadow-[0_4px_16px_rgb(0_0_0/4%)]"
        >
          {receipt.is_test && (
            <p className="mb-4 rounded-[8px] border border-[#f5c46b] bg-[#fff8eb] py-1 text-center text-xs font-semibold tracking-[0.2em] text-[#8a5a00]">
              TEST MODE · NO REAL MONEY MOVED
            </p>
          )}
          <div className="flex items-center gap-2">
            <img src="/images/app/paysplit-icon-30.svg" alt="" width={30} height={30} className="block size-[30px]" />
            <span className="text-base font-medium text-[#171918]">{receipt.issuer.name}</span>
          </div>
          <h2 id="receipt-title" className="mt-4 text-xl leading-7 font-semibold text-[#171918]">
            {receipt.title}
          </h2>
          <p className="mt-1 text-sm text-[#555653]">Receipt no. {receipt.receipt_number}</p>
          <p className="mt-5 text-[32px] leading-[39px] font-semibold text-[#171918]">
            <MoneyText minor={receipt.total_minor} />
          </p>
          <p className="text-sm text-[#555653]">{receipt.status_label}</p>

          <dl className="mt-5">
            <Row label="Date and time">{formatDateTime(receipt.date_time, { withZone: true })}</Row>
            <Row label="Type">{receipt.type_label}</Row>
            <Row label="Reference">
              <span className="font-mono">{receipt.reference}</span>
            </Row>
            <Row label="From">
              {receipt.source.label}
              {receipt.source.masked_account && <span className="block font-mono text-xs text-[#555653]">{maskAccount(receipt.source.masked_account)}</span>}
            </Row>
            <Row label="To">
              {receipt.destination.label}
              {(receipt.destination.masked_account || receipt.destination.bank_name) && (
                <span className="block text-xs text-[#555653]">
                  {[maskAccount(receipt.destination.masked_account), receipt.destination.bank_name].filter(Boolean).join(" · ")}
                </span>
              )}
            </Row>
            <Row label="Amount">
              <MoneyText minor={receipt.amount_minor} />
            </Row>
            <Row label="Fee">
              <MoneyText minor={receipt.fee_minor} />
            </Row>
            <Row label="Total">
              <MoneyText minor={receipt.total_minor} className="font-semibold" />
            </Row>
            {receipt.provider_reference && (
              <Row label="Bank reference">
                <span className="font-mono">{receipt.provider_reference}</span>
              </Row>
            )}
            {receipt.split_reference && (
              <Row label="Split reference">
                <span className="font-mono">{receipt.split_reference}</span>
              </Row>
            )}
            {receipt.rule_name && <Row label="Rule">{receipt.rule_name}</Row>}
          </dl>

          <p className="mt-5 border-t border-[#e4e4e4] pt-4 text-xs leading-5 text-[#555653]">
            Generated {formatDateTime(receipt.generated_at, { withZone: true })}.
            {receipt.issuer.support_email && <> Questions? {receipt.issuer.support_email}</>}
          </p>
        </article>

        <ReceiptActions transactionId={transactionId} receipt={receipt} />
      </div>
    </div>
  )
}
