import type { TransactionStatus } from "@/components/common/StatusBadge"

/**
 * Dashboard figures. The accounts and splits APIs aren't wired yet, so the page shows
 * EMPTY_DASHBOARD (empty states, no made-up numbers) until they are.
 */

export type ActivityKind = "wallet" | "beneficiary"

export type Activity = {
  id: string
  destination: string
  kind: ActivityKind
  category: string
  date: string
  status: TransactionStatus
  /** Negative for money leaving the salary account. */
  amount: number
}

export type WalletSummary = {
  id: string
  name: string
  category: "Vacation" | "Emergency" | "Investment"
  balance: number
}

/** One month in the cash-flow chart, in thousands of naira. */
export type CashFlowPoint = {
  label: string
  wallets: number
  beneficiaries: number
  /** Exact figures shown in the tooltip for this month. */
  detail?: { date: string; inflow: number; outflow: number; inflowChange: number; outflowChange: number }
}

export type DashboardData = {
  salaryBalance: number
  splitAllocation: { amount: number; runningSplits: number; shareOfSalary: number } | null
  wallets: { total: number; active: number; targets: number } | null
  nextSplitRun: string | null
  fundsAvailable: boolean
  cashFlow: { total: number; changePercent: number; points: CashFlowPoint[] }
  partition: { remaining: number; wallets: number; beneficiaries: number }
  activities: Activity[]
  totalActivities: number
  walletList: WalletSummary[]
}

const MONTHS = ["Jun 25", "Jul 25", "Aug 25", "Sep 25", "Oct 25", "Nov 25", "Dec 25", "Jan 25", "Feb 25"]

/** A new account: no rules, wallets or activity yet. */
export const EMPTY_DASHBOARD: DashboardData = {
  salaryBalance: 0,
  splitAllocation: null,
  wallets: null,
  nextSplitRun: null,
  fundsAvailable: false,
  cashFlow: {
    total: 0,
    changePercent: 0,
    points: MONTHS.map((label) => ({ label, wallets: 0, beneficiaries: 0 })),
  },
  partition: { remaining: 0, wallets: 0, beneficiaries: 0 },
  activities: [],
  totalActivities: 0,
  walletList: [],
}

export const DATE_RANGES = ["Dec 01 - Dec 09", "Last 30 days", "Last 6 months", "Last 12 months"] as const
