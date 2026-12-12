import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query"

import { useSignedIn } from "@/features/destinations/hooks"
import { isApiError } from "@/lib/api-client"

import { getReceipt, getTransaction, getTransactionTrace, listTransactions } from "./api"
import { receiptKey, traceKey, transactionKey, transactionListKey, transactionPageKey } from "./keys"
import type { TransactionDetail, TransactionFilters, TransactionPage, TransactionTrace } from "./types"

export const HISTORY_PAGE_SIZE = 20
/** A pending or retrying transaction is refreshed this often while its page is open. */
export const TRANSACTION_POLL_MS = 15_000

/** GET /transactions with "Load more": each page continues from the last page's cursor. */
export function useTransactions(filters: TransactionFilters) {
  return useInfiniteQuery({
    queryKey: transactionListKey(filters),
    queryFn: ({ pageParam }) => listTransactions(filters, pageParam, HISTORY_PAGE_SIZE),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    enabled: useSignedIn(),
  })
}

/** Rows per numbered page of the history table. */
export const HISTORY_TABLE_PAGE_SIZE = 10

/**
 * Where a history table's pages come from when they aren't the signed-in customer's own: the admin
 * console's view of one customer. Its rows open without the customer-only receipt, with `trace`.
 */
export type HistorySource = {
  /** Query key prefix; the filters and page are added to it. */
  key: readonly unknown[]
  load: (filters: TransactionFilters, page: number, limit: number) => Promise<TransactionPage>
  trace?: (transactionId: string) => TraceSource
}

/** GET /transactions?page=N: one numbered page, keeping the last page on screen while the next loads. */
export function useTransactionPage(filters: TransactionFilters, page: number, source?: HistorySource) {
  const signedIn = useSignedIn()
  return useQuery({
    queryKey: source ? [...source.key, filters, page] : transactionPageKey(filters, page),
    queryFn: () => (source ? source.load(filters, page, HISTORY_TABLE_PAGE_SIZE) : listTransactions(filters, null, HISTORY_TABLE_PAGE_SIZE, page)),
    placeholderData: keepPreviousData,
    enabled: source ? true : signedIn,
  })
}

/** Still waiting on an outcome: pending, retrying, or anything the bank hasn't confirmed. */
export function isSettling(detail: Pick<TransactionDetail, "display_status" | "is_uncertain"> | undefined) {
  return Boolean(detail?.is_uncertain) || detail?.display_status === "pending" || detail?.display_status === "retrying"
}

/** GET /transactions/{id}; polled every 15 s while it's pending, retrying or uncertain. */
export function useTransaction(id: string | undefined) {
  return useQuery({
    queryKey: transactionKey(id ?? ""),
    queryFn: () => getTransaction(id!),
    enabled: useSignedIn() && Boolean(id),
    refetchInterval: (query) => (isSettling(query.state.data) ? TRANSACTION_POLL_MS : false),
    refetchIntervalInBackground: false,
  })
}

/** GET /transactions/{id}/receipt. A 409 (not available yet) is an answer, not something to retry. */
export function useReceipt(id: string | undefined) {
  return useQuery({
    queryKey: receiptKey(id ?? ""),
    queryFn: () => getReceipt(id!),
    enabled: useSignedIn() && Boolean(id),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 1,
  })
}

/** GET /transactions/{id}/trace, fetched only once the "How this happened" section is opened. */
export function useTransactionTrace(id: string, open: boolean, source?: TraceSource) {
  const signedIn = useSignedIn()
  return useQuery({
    queryKey: source?.queryKey ?? traceKey(id),
    queryFn: source?.load ?? (() => getTransactionTrace(id)),
    enabled: (source ? true : signedIn) && open,
    staleTime: 60_000,
  })
}

/** Where a trace comes from when it isn't the signed-in customer's (the admin console). */
export type TraceSource = {
  queryKey: readonly unknown[]
  load: () => Promise<TransactionTrace>
  /** Link for a split; the customer's split page by default. */
  executionPath?: (id: string) => string
  /** Link for a related transaction, or null for plain text; the customer's page by default. */
  transactionPath?: (id: string) => string | null
}
