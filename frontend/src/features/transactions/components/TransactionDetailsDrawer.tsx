import { useState, type ReactNode } from "react"
import { cn } from "cn"
import { Dialog } from "radix-ui"

import { formatNairaWhole } from "@/lib/format"

import { isVoided, type Perspective, SIDE_COLOUR, SIDE_SIGN, sideOf } from "../amount"
import { receiptPdfPath } from "../api"
import { fetchFile, saveFile } from "../download"
import { useTransaction, type HistorySource } from "../hooks"
import { RECEIPT_UNAVAILABLE } from "../labels"
import { destinationText } from "../rows"
import type { TransactionDetail, TransactionListItem } from "../types"
import { TestTag, TransactionStatus } from "./TransactionBits"
import { TraceSection } from "./TraceSection"

const PARTY_KINDS: Record<string, string> = {
  wallet: "Wallet",
  beneficiary: "Beneficiary",
  salary_account: "Salary account",
  external: "External account",
}

const TYPE_KINDS: Record<string, string> = {
  wallet_allocation: "Wallet",
  wallet_to_salary: "Salary account",
  beneficiary_transfer: "Beneficiary",
  transfer_reversal: "Salary account",
  salary_credit: "Salary account",
}

/** "Oct 25, 2026 at 09:00 AM" in the user's time zone. */
function timestamp(value: string, timeZone: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone }).format(date)
  const time = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone }).format(date)
  return `${day} at ${time}`
}

function Row({ label, strong = false, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 min-[420px]:flex-row min-[420px]:items-start min-[420px]:justify-between min-[420px]:gap-4">
      <dt className="shrink-0 text-[#6b6b6b]">{label}</dt>
      <dd className={cn("min-w-0 break-words text-[#171918] min-[420px]:text-right", strong && "font-semibold")}>{children}</dd>
    </div>
  )
}

type DrawerProps = {
  /** The transaction to show, or null when the drawer is closed. */
  transactionId: string | null
  /** The row that was clicked, shown straight away while the full detail loads. */
  item?: TransactionListItem
  timeZone?: string
  onClose: () => void
  /** Someone else's transaction (admin): shown from the row, with its trace, and no receipt export. */
  source?: HistorySource
  /** Whose money the amount is about (a wallet's own page flips wallet moves). */
  perspective?: Perspective
}

/** Figma "Transaction Details": a sheet from the right with the amount, parties and receipt export. */
export function TransactionDetailsDrawer({ transactionId, item, timeZone = "Africa/Lagos", onClose, source, perspective }: DrawerProps) {
  return (
    <Dialog.Root open={Boolean(transactionId)} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(0_0_0/30%)] backdrop-blur-[6px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cn(
            "fixed top-0 right-0 z-50 flex max-h-dvh w-full flex-col overflow-y-auto bg-[#fff] font-jakarta text-[#171918] shadow-ui-xl outline-none sm:w-[480px]",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-8",
          )}
        >
          {transactionId && <DrawerBody transactionId={transactionId} item={item} timeZone={timeZone} source={source} perspective={perspective} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function DrawerBody({
  transactionId,
  item,
  timeZone,
  source,
  perspective,
}: {
  transactionId: string
  item?: TransactionListItem
  timeZone: string
  source?: HistorySource
  perspective?: Perspective
}) {
  // The customer endpoint only knows the signed-in customer's own transactions.
  const query = useTransaction(source ? undefined : transactionId)
  const data: TransactionDetail | TransactionListItem | undefined = query.data ?? item
  const detail = query.data
  const side = data ? sideOf(data.type, data.direction, perspective) : "debit"

  return (
    <>
      <div className="flex h-[73px] shrink-0 items-center justify-between gap-4 px-4 sm:px-6">
        <Dialog.Title className="text-lg leading-6 font-medium text-[#101828]">Transaction Details</Dialog.Title>
        <Dialog.Close aria-label="Close" className="flex size-8 items-center justify-center rounded-[8px] hover:bg-[#f2f2f2] focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none">
          <img src="/images/auth/x-close.svg" alt="" width={24} height={24} className="block size-6" />
        </Dialog.Close>
      </div>

      <div className="bg-[#f5f6fa] p-4 sm:p-6">
        {data ? (
          <div className="border-b border-[#e4e4e4] bg-[#fff]">
            <div className="flex flex-col items-center gap-1 border-b border-[#e4e4e4] px-4 pt-[30px] pb-6 text-center sm:px-6">
              <p className="text-sm leading-5 text-[#1d2939]">
                {side === "credit" ? "Total Received Amount" : "Total Disbursed Amount"}
              </p>
              <p
                className={cn(
                  "text-[34px] leading-[44px] font-bold tracking-[-0.5px] tabular-nums sm:text-[40px] sm:leading-[48px]",
                  isVoided(data.display_status, data.is_uncertain)
                    ? "text-ink-500 line-through"
                    : SIDE_COLOUR[side],
                )}
              >
                {SIDE_SIGN[side]}
                {formatNairaWhole(detail ? detail.total_minor : data.amount_minor)}
              </p>
              <span className="flex items-center gap-2">
                <TransactionStatus item={data} />
                {data.is_test && <TestTag />}
              </span>
            </div>
            <dl className="flex flex-col gap-5 px-4 py-8 text-sm leading-5 sm:px-6 sm:py-[42px]">
              {(detail?.source?.label ?? data.source_label) && (
                <Row label="Source" strong>
                  {detail?.source?.label ?? data.source_label}
                </Row>
              )}
              <Row label="Recipient / Destination" strong>
                {detail?.destination?.label ?? data.destination_label ?? destinationText(data)}
              </Row>
              <Row label="Destination Type" strong>
                {PARTY_KINDS[detail?.destination?.kind ?? ""] ?? TYPE_KINDS[data.type] ?? data.type_label}
              </Row>
              <Row label="Timestamp">{timestamp(data.created_at, timeZone)}</Row>
              <Row label="Settlement Reference">Ref: {data.reference}</Row>
            </dl>
          </div>
        ) : query.isError ? (
          <p role="alert" className="bg-[#fff] p-6 text-sm text-[#171918]">
            We couldn't load this transaction.
          </p>
        ) : (
          <div role="status" aria-label="Loading transaction" className="h-[340px] animate-pulse bg-[#fff]" />
        )}
      </div>

      {source ? (
        source.trace && (
          <div className="px-4 pb-6 sm:px-6">
            <TraceSection transactionId={transactionId} timeZone={timeZone} source={source.trace(transactionId)} />
          </div>
        )
      ) : (
        <div className="flex min-h-[90px] shrink-0 flex-wrap items-center justify-end gap-3 border-t border-[#e4e4e4] px-4 py-4 sm:px-6">
          {data && <ExportReceipt transactionId={transactionId} reference={data.reference} available={data.receipt_available} />}
        </div>
      )}
    </>
  )
}

/** "Export": downloads the receipt PDF once the transaction has succeeded. */
function ExportReceipt({ transactionId, reference, available }: { transactionId: string; reference: string; available: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setError(null)
    try {
      saveFile(await fetchFile(receiptPdfPath(transactionId), `paysplit-receipt-${reference}.pdf`))
    } catch {
      setError("We couldn't download the receipt. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void run()}
        disabled={!available || busy}
        title={available ? undefined : RECEIPT_UNAVAILABLE}
        className="flex h-10 items-center gap-2 rounded-[10px] px-3 text-[15px] leading-5 font-medium text-[#171918] transition-colors hover:bg-[#f2f2f2] focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
      >
        <img src="/images/transactions/export-dark.png" alt="" width={18} height={18} className="block size-[18px]" />
        {busy ? "Exporting…" : "Export"}
      </button>
      {!available && <p className="max-w-[240px] text-right text-xs leading-4 text-[#555653]">{RECEIPT_UNAVAILABLE}</p>}
      {error && (
        <p role="alert" className="text-xs leading-4 text-[#a03d3d]">
          {error}
        </p>
      )}
    </div>
  )
}
