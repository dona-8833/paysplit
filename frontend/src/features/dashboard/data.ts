import type { TransactionStatus } from "@/components/common/StatusBadge"
import { DEMO_USER } from "@/config/constants"

/**
 * Dashboard figures for a user who has finished setup.
 * Placeholder data (from the design) until the accounts and splits APIs exist.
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
  account: { number: string; maskedNumber: string; name: string; bank: string; tier: string }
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

const ACCOUNT = {
  number: DEMO_USER.account.number,
  maskedNumber: DEMO_USER.account.maskedNumber,
  name: DEMO_USER.fullName,
  bank: DEMO_USER.account.bankName,
  tier: DEMO_USER.tier,
}

const MONTHS = ["Jun 25", "Jul 25", "Aug 25", "Sep 25", "Oct 25", "Nov 25", "Dec 25", "Jan 25", "Feb 25"]

export const POPULATED_DASHBOARD: DashboardData = {
  salaryBalance: 850_000,
  account: ACCOUNT,
  splitAllocation: { amount: 612_500, runningSplits: 6, shareOfSalary: 72 },
  wallets: { total: 1_610_000, active: 4, targets: 4 },
  nextSplitRun: "Nov 25, 2026",
  fundsAvailable: false,
  cashFlow: {
    total: 850_000,
    changePercent: 18,
    points: [
      { label: "Jun 25", wallets: 50, beneficiaries: 0 },
      { label: "Jul 25", wallets: 0, beneficiaries: 53 },
      { label: "Aug 25", wallets: 61, beneficiaries: 31 },
      { label: "Sep 25", wallets: 38, beneficiaries: 0 },
      {
        label: "Oct 25",
        wallets: 54,
        beneficiaries: 20,
        detail: { date: "December 05, 2025", inflow: 525_250, outflow: 135_000, inflowChange: 2.5, outflowChange: 2.5 },
      },
      { label: "Nov 25", wallets: 0, beneficiaries: 37 },
      { label: "Dec 25", wallets: 76, beneficiaries: 0 },
      { label: "Jan 25", wallets: 34, beneficiaries: 62 },
      { label: "Feb 25", wallets: 0, beneficiaries: 33 },
    ],
  },
  partition: { remaining: 237_500, wallets: 477_500, beneficiaries: 135_000 },
  activities: [
    { id: "a1", destination: "Dec Trip Fund Wallet", kind: "wallet", category: "Savings", date: "Nov 21, 2025", status: "Success", amount: -850_000 },
    { id: "a2", destination: "Dec Trip Fund Wallet", kind: "wallet", category: "Savings", date: "Nov 29, 2025", status: "Success", amount: 150_000 },
  ],
  totalActivities: 7,
  walletList: [
    { id: "w1", name: "Dec Trip Fund", category: "Vacation", balance: 220_000 },
    { id: "w2", name: "Emergency Buffer", category: "Emergency", balance: 220_000 },
    { id: "w3", name: "Wealth Pocket", category: "Investment", balance: 220_000 },
  ],
}

/** A new account: no rules, wallets or activity yet. */
export const EMPTY_DASHBOARD: DashboardData = {
  salaryBalance: 0,
  account: ACCOUNT,
  splitAllocation: null,
  wallets: null,
  nextSplitRun: null,
  fundsAvailable: false,
  cashFlow: {
    total: 0,
    changePercent: 18,
    points: MONTHS.map((label) => ({ label, wallets: 0, beneficiaries: 0 })),
  },
  partition: { remaining: 0, wallets: 0, beneficiaries: 0 },
  activities: [],
  totalActivities: 0,
  walletList: [],
}

export const DATE_RANGES = ["Dec 01 - Dec 09", "Last 30 days", "Last 6 months", "Last 12 months"] as const

/** Notification carousel slides shown in the hero. */
export const NOTIFICATIONS = {
  populated: [
    "Split ₦47,500 to Emergency wallet account Lorem Ipsum is simply dummy.",
    "Split ₦120,000 to Dec Trip Fund wallet completed successfully.",
    "Your next salary split runs on Nov 25, 2026.",
  ],
  empty: [
    "Welcome to Paysplit your next step is to complete onboarding Lorem Ipsum is simply dummy.",
    "Verify your identity to unlock splitting and get a dedicated account number.",
    "Add your salary source and set your first rule to start splitting.",
  ],
}
