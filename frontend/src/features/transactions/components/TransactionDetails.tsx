import { Dialog } from "radix-ui"

import { StatusBadge } from "@/components/common/StatusBadge"
import { formatNaira } from "@/lib/format"
import type { Transaction } from "../data"
import { formatDetailDate, KIND_STYLES } from "../format"
import { exportReceipt } from "../receipt"

type DetailRowProps = { label: string; value: string; strong?: boolean }

function DetailRow({ label, value, strong = false }: DetailRowProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-sm leading-5 text-[#667085]">{label}</dt>
      <dd className={strong ? "text-right text-sm leading-5 font-semibold text-[#101828]" : "text-right text-sm leading-5 text-[#101828]"}>
        {value}
      </dd>
    </div>
  )
}

type TransactionDetailsProps = {
  transaction: Transaction | null
  onClose: () => void
}

/** Receipt for one ledger entry, in a sheet pinned to the top-right (Figma "Transaction Details"). */
export function TransactionDetails({ transaction, onClose }: TransactionDetailsProps) {
  return (
    <Dialog.Root open={transaction !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(0_0_0/40%)] backdrop-blur-[6px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="fixed top-0 right-0 z-50 flex max-h-dvh w-full max-w-[480px] flex-col overflow-y-auto bg-[#fff] font-dm-sans text-[#101828] shadow-ui-xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right-8 data-[state=open]:fade-in-0"
        >
          {transaction && (
            <>
              <div className="flex h-[72px] shrink-0 items-center justify-between pr-4 pl-6">
                <Dialog.Title className="text-lg leading-7 font-medium">Transaction Details</Dialog.Title>
                <Dialog.Close
                  aria-label="Close"
                  className="flex rounded-[8px] p-2 transition-colors hover:bg-ink-200/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <img src="/images/auth/x-close.svg" alt="" width={24} height={24} className="block size-6" />
                </Dialog.Close>
              </div>

              <div className="bg-[#f6f8fc] p-6">
                <div className="border-b border-[#e4e4e4] bg-[#fff]">
                  <div className="flex flex-col items-center px-6 pt-[21px] pb-6 text-center">
                    <p className="text-sm leading-5 text-[#344054]">
                      {transaction.kind === "salary" ? "Total Received Amount" : "Total Disbursed Amount"}
                    </p>
                    <p className="mt-px text-[40px] leading-[50px] font-bold tracking-[-0.4px] text-[#000]">
                      {formatNaira(transaction.amount)}
                    </p>
                    <StatusBadge status={transaction.status} className="mt-[6px]" />
                  </div>
                  <dl className="flex flex-col gap-[21px] border-t border-[#e4e4e4] px-6 pt-[41px] pb-[24px]">
                    <DetailRow label="Recipient / Destination" value={transaction.recipient} strong />
                    <DetailRow label="Destination Type" value={KIND_STYLES[transaction.kind].label} strong />
                    <DetailRow label="Timestamp" value={formatDetailDate(transaction.timestamp)} />
                    <DetailRow label="Settlement Reference" value={`Ref: ${transaction.reference}`} />
                  </dl>
                </div>
              </div>

              <div className="flex h-[90px] shrink-0 items-center justify-end border-t border-[#e4e7ec] px-6">
                <button
                  type="button"
                  onClick={() => exportReceipt(transaction)}
                  className="flex h-11 items-center gap-2 rounded-[8px] px-4 text-sm leading-5 text-[#101828] transition-colors hover:bg-[#f2f4f7]"
                >
                  <img src="/images/transactions/export-dark.png" alt="" width={18} height={18} className="block size-[18px]" />
                  Export
                </button>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
