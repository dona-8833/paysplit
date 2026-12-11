import { useQuery } from "@tanstack/react-query"
import { matchPath, useLocation } from "react-router"

import { useSignedIn } from "@/features/destinations/hooks"
import { isSettling } from "@/features/transactions/hooks"
import { transactionKey } from "@/features/transactions/keys"
import type { TransactionDetail } from "@/features/transactions/types"

import { getSystemStatus } from "./api"

export const systemStatusKey = ["system", "status"] as const
export const SYSTEM_STATUS_POLL_MS = 2 * 60_000

/** Pages where a payout delay matters: dashboard, transactions, splits and destinations (wallets and beneficiaries). */
const WATCHED_PATHS = ["/dashboard", "/transactions", "/splits", "/splits/*", "/wallet", "/wallet/*"]

/** The transaction detail page also watches, but only while the transaction is still settling. */
function usePendingTransactionOnPage() {
  const { pathname } = useLocation()
  const match = matchPath("/transactions/:transactionId", pathname)
  const id = match?.params.transactionId ?? ""
  // Reads the detail page's own cached query; never fetches by itself.
  const detail = useQuery<TransactionDetail>({ queryKey: transactionKey(id), enabled: false })
  return Boolean(match) && isSettling(detail.data)
}

/** Whether the current page should watch for payout delays. */
export function useWatchesSystemStatus() {
  const { pathname } = useLocation()
  const pendingTransaction = usePendingTransactionOnPage()
  if (matchPath("/transactions/:transactionId/*", pathname) || matchPath("/transactions/:transactionId", pathname)) {
    return pendingTransaction
  }
  return WATCHED_PATHS.some((path) => matchPath(path, pathname))
}

/**
 * GET /system/status, every 2 minutes while the tab is visible, and only on watched pages. A
 * failure (including a server without this endpoint yet) just means no banner.
 */
export function useSystemStatus() {
  const watches = useWatchesSystemStatus()
  const signedIn = useSignedIn()
  const enabled = signedIn && watches
  const query = useQuery({
    queryKey: systemStatusKey,
    queryFn: getSystemStatus,
    enabled,
    refetchInterval: SYSTEM_STATUS_POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: false,
  })
  return { ...query, enabled }
}
