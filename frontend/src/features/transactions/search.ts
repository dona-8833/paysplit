import type { Transaction } from "./data"

/** Entries whose reference, destination or category contain the search text. */
export function searchTransactions(transactions: Transaction[], query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return transactions
  return transactions.filter((tx) => `${tx.reference} ${tx.destination} ${tx.category}`.toLowerCase().includes(needle))
}
