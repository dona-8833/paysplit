import { buildLedger, type LedgerEntry } from "@/features/transactions/data"

/**
 * Wallets and beneficiaries.
 * Placeholder data (from the design) until the destinations API exists.
 */

export type LinkedRule = {
  method: "percentage" | "fixed"
  /** Percent of salary, or a naira amount. */
  value: number
  /** ISO date. */
  lastModified: string
}

export type Wallet = {
  id: string
  name: string
  category: string
  /** Name from ACCENT_COLORS. */
  accent: string
  /** Savings goal in naira; null for wallets without one. */
  target: number | null
  totalAllocated: number
  totalMovedBack: number
  /** ISO date. */
  createdAt: string
  rule: LinkedRule | null
}

export type BeneficiaryStatus = "active" | "paused"

export type Beneficiary = {
  id: string
  name: string
  bankName: string
  accountNumber: string
  category: string
  narration: string
  status: BeneficiaryStatus
  /** ISO date of the next scheduled split. */
  nextSplit: string
  totalAllocated: number
  rule: LinkedRule | null
}

export function walletBalance(wallet: Pick<Wallet, "totalAllocated" | "totalMovedBack">) {
  return wallet.totalAllocated - wallet.totalMovedBack
}

/** Share of the target reached, 0 to 100; null without a target. */
export function goalPercent(wallet: Wallet) {
  if (!wallet.target) return null
  return Math.min(100, Math.round((walletBalance(wallet) / wallet.target) * 100))
}

const RULE: LinkedRule = { method: "percentage", value: 20, lastModified: "2025-11-21" }
const LOREM = "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Suspendisse"

export const INITIAL_WALLETS: Wallet[] = [
  {
    id: "dec-trip-fund",
    name: "Dec Trip Fund",
    category: "Vacation",
    accent: "Green",
    target: 1_500_000,
    totalAllocated: 1_450_000,
    totalMovedBack: 1_000_000,
    createdAt: "2026-12-23",
    rule: RULE,
  },
  {
    id: "emergency-buffer",
    name: "Emergency Buffer",
    category: "Emergency",
    accent: "Orange",
    target: 1_500_000,
    totalAllocated: 1_125_000,
    totalMovedBack: 0,
    createdAt: "2026-12-23",
    rule: { method: "fixed", value: 75_000, lastModified: "2025-11-21" },
  },
  {
    id: "wealth-pocket",
    name: "Wealth Pocket",
    category: "Investment",
    accent: "Purple",
    target: 1_500_000,
    totalAllocated: 1_600_000,
    totalMovedBack: 250_000,
    createdAt: "2026-12-23",
    rule: RULE,
  },
]

function beneficiary(
  id: string,
  name: string,
  bankName: string,
  accountNumber: string,
  category: string,
  status: BeneficiaryStatus = "active",
): Beneficiary {
  return {
    id,
    name,
    bankName,
    accountNumber,
    category,
    narration: LOREM,
    status,
    nextSplit: "2025-11-25",
    totalAllocated: 2_610_000,
    rule: RULE,
  }
}

export const INITIAL_BENEFICIARIES: Beneficiary[] = [
  beneficiary("funke-adebayo", "Funke Adebayo", "Zenith Bank PLC", "1029384857", "Food & Drinks"),
  beneficiary("glory-adebayo", "Glory Adebayo", "Access Bank", "0123456789", "Family Support"),
  beneficiary("tunde-bakare", "Tunde Bakare", "Guaranty Trust Bank", "0234567891", "Rent & Housing"),
  beneficiary("amaka-okafor", "Amaka Okafor", "Kuda Bank", "2034567812", "Education"),
  beneficiary("chidi-nwosu", "Chidi Nwosu", "First Bank of Nigeria", "3045678123", "Bills & Utilities", "paused"),
  beneficiary("bisi-alade", "Bisi Alade", "United Bank for Africa", "2145678234", "Food & Drinks"),
  beneficiary("emeka-obi", "Emeka Obi", "Wema Bank", "0256789345", "Savings", "paused"),
]

/** Money in (allocations from salary) and money out of wallets, as in "All Wallet Activity". */
export const WALLET_ACTIVITY = buildLedger(
  [
    { destination: "Dec Trip Fund Wallet", recipient: "Dec Trip Fund", kind: "wallet", category: "Savings" },
    { destination: "Emergency Buffer Wallet", recipient: "Emergency Buffer", kind: "wallet", category: "Emergency" },
    { destination: "Dec Trip Fund Wallet", recipient: "Dec Trip Fund", kind: "wallet", category: "Savings" },
    { destination: "Emergency Buffer Wallet", recipient: "Emergency Buffer", kind: "wallet", category: "Emergency" },
    { destination: "Split from Salary", recipient: "Salary Account", kind: "salary", category: "Salary" },
  ],
  2045,
  "wallet-activity",
)

const HISTORY_LENGTH = 36

/** One wallet's history: moves out of the wallet and splits into it from salary. */
export function walletHistory(wallet: Wallet) {
  const out: LedgerEntry = {
    destination: `${wallet.name} Wallet`,
    recipient: wallet.name,
    kind: "wallet",
    category: wallet.category,
  }
  const split: LedgerEntry = { destination: "Split from Salary", recipient: wallet.name, kind: "salary", category: "Salary" }
  return buildLedger([out, out, out, out, split], HISTORY_LENGTH, wallet.id)
}

/** Payouts to one beneficiary. */
export function transferHistory(person: Beneficiary) {
  return buildLedger(
    [{ destination: `Transfer to ${person.name}`, recipient: person.name, kind: "beneficiary", category: person.category }],
    HISTORY_LENGTH,
    person.id,
  )
}
