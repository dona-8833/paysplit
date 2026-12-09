import { downloadCsv } from "@/lib/csv"
import type { Transaction } from "./data"
import { formatDetailDate, formatSignedAmount, formatTableDate, KIND_STYLES } from "./format"

/** Downloads one entry as a CSV receipt. */
export function exportReceipt(transaction: Transaction) {
  downloadCsv(`paysplit-${transaction.reference}.csv`, [
    ["Field", "Value"],
    ["Reference", transaction.reference],
    ["Recipient / Destination", transaction.recipient],
    ["Destination Type", KIND_STYLES[transaction.kind].label],
    ["Category", transaction.category],
    ["Timestamp", formatDetailDate(transaction.timestamp)],
    ["Status", transaction.status],
    ["Amount (NGN)", String(transaction.amount)],
  ])
}

/** Downloads a list of entries as a CSV statement. */
export function exportStatement(filename: string, transactions: Transaction[]) {
  downloadCsv(filename, [
    ["Reference", "Destination", "Type", "Category", "Date", "Status", "Amount (NGN)"],
    ...transactions.map((tx) => [
      tx.reference,
      tx.destination,
      KIND_STYLES[tx.kind].label,
      tx.category,
      formatTableDate(tx.timestamp),
      tx.status,
      formatSignedAmount(tx).replace("₦", "").replaceAll(",", ""),
    ]),
  ])
}
