import type { QueryClient } from "@tanstack/react-query"

import type { TransactionFilters } from "./types"

/**
 * Query keys for money views. Kept free of other imports so any mutation (Run Now, Move to Salary,
 * rule changes) can refresh the dashboard and history without import cycles.
 */
export const dashboardKey = ["dashboard"] as const
export const dashboardPeriodKey = (period: unknown) => ["dashboard", period] as const
export const transactionsKey = ["transactions"] as const
export const transactionListKey = (filters: TransactionFilters) => ["transactions", filters] as const
export const transactionPageKey = (filters: TransactionFilters, page: number) => ["transactions", filters, "page", page] as const
export const transactionKey = (id: string) => ["transactions", id] as const
export const receiptKey = (id: string) => ["transactions", id, "receipt"] as const
export const traceKey = (id: string) => ["transactions", id, "trace"] as const

/** Money moved: refresh the dashboard and every transaction view. */
export function invalidateMoneyViews(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: dashboardKey }),
    queryClient.invalidateQueries({ queryKey: transactionsKey }),
    // Money moving can post an in-app notification: show it on the bell straight away.
    queryClient.invalidateQueries({ queryKey: ["me", "inbox"] }), // inboxKey in features/inbox/hooks
  ])
}
