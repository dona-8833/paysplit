import type { DashboardData } from "@/features/dashboard/data"

/** A set-up account, for component tests only (the app shows real data or empty states). */
export const POPULATED_DASHBOARD: DashboardData = {
  salaryBalance: 850_000,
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
