import type { TransactionStatus } from "@/components/common/StatusBadge"

/**
 * Split ledger entries.
 * Placeholder data (from the design) until the transactions API exists.
 */

/** wallet: moved into one of the user's wallets; beneficiary: paid out to someone; salary: income received. */
export type TransactionKind = "wallet" | "beneficiary" | "salary"

export type Transaction = {
  id: string
  reference: string
  destination: string
  /** Wallet or person on the receiving end, as shown in the details panel. */
  recipient: string
  kind: TransactionKind
  category: string
  /** ISO timestamp. */
  timestamp: string
  status: TransactionStatus
  /** Positive amount in naira; direction follows from the kind. */
  amount: number
}

export const TOTAL_TRANSACTIONS = 2045
export const PAGE_SIZE = 10

export type LedgerEntry = Pick<Transaction, "destination" | "recipient" | "kind" | "category">

/** The repeating pattern of entries in the design's table. */
const PATTERN: LedgerEntry[] = [
  { destination: "Dec Trip Fund Wallet", recipient: "Dec Trip Fund", kind: "wallet", category: "Savings" },
  { destination: "Transfer to Funke Adebayo", recipient: "Funke Adebayo", kind: "beneficiary", category: "Food & Drinks" },
  { destination: "Transfer to Glory Adebayo", recipient: "Glory Adebayo", kind: "beneficiary", category: "Family Support" },
  { destination: "Emergency Buffer Wallet", recipient: "Emergency Buffer", kind: "wallet", category: "Emergency" },
  { destination: "Transfer from Talent Nation", recipient: "Talent Nation", kind: "salary", category: "Salary" },
]

const FIRST_TIMESTAMP = Date.UTC(2025, 10, 21, 11, 0) // Nov 21, 2025 12:00 PM in Lagos (UTC+1)
const SPACING_MS = 6 * 60 * 60 * 1000

function pad(value: number, length: number) {
  return String(value).padStart(length, "0")
}

/**
 * Placeholder ledger: `count` entries cycling through `pattern`, newest first.
 * `idPrefix` keeps ids unique between ledgers.
 */
export function buildLedger(pattern: LedgerEntry[], count: number, idPrefix = "tx"): Transaction[] {
  return Array.from({ length: count }, (_, index) => {
    // The design shows ten entries of the same day; later ones step back in time.
    const time = new Date(FIRST_TIMESTAMP - (index < PAGE_SIZE ? 0 : (index - PAGE_SIZE + 1) * SPACING_MS))
    const date = `${time.getUTCFullYear()}${pad(time.getUTCMonth() + 1, 2)}${pad(time.getUTCDate(), 2)}`
    return {
      ...pattern[index % pattern.length],
      id: `${idPrefix}-${index + 1}`,
      reference: `PAY-${date}-${pad(9901 - index, 4)}`,
      timestamp: time.toISOString(),
      status: "Success",
      amount: 850_000,
    }
  })
}

export const TRANSACTIONS = buildLedger(PATTERN, TOTAL_TRANSACTIONS)
