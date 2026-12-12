import { api } from "@/lib/api-client"

import {
  DISPLAY_STATUSES,
  type DisplayStatus,
  type ReceiptData,
  type StatementAccount,
  type StatementFormat,
  type TransactionDetail,
  type TransactionFilters,
  type TransactionListItem,
  type TransactionPage,
  type TraceAttempt,
  type TransactionTrace,
} from "./types"

type Raw = Record<string, unknown>

const id = (value: string) => encodeURIComponent(value)

const isRecord = (value: unknown): value is Raw => Boolean(value) && typeof value === "object" && !Array.isArray(value)

/** An unknown status is shown as pending: it must never look like a success. */
function displayStatus(value: unknown): DisplayStatus {
  return DISPLAY_STATUSES.includes(value as DisplayStatus) ? (value as DisplayStatus) : "pending"
}

export function toListItem(raw: Raw): TransactionListItem {
  const item = raw as unknown as TransactionListItem
  return {
    ...item,
    direction: item.direction === "in" || item.direction === "out" ? item.direction : "internal",
    display_status: displayStatus(raw.display_status),
    fee_minor: typeof raw.fee_minor === "number" ? raw.fee_minor : 0,
    category: item.category ?? null,
    source_label: item.source_label ?? null,
    destination_label: item.destination_label ?? null,
    is_uncertain: raw.is_uncertain === true,
    receipt_available: raw.receipt_available === true,
    is_test: raw.is_test === true,
  }
}

/** The detail, with any section the server leaves out treated as absent rather than crashing the page. */
export function toDetail(raw: Raw): TransactionDetail {
  const item = toListItem(raw)
  const record = <T,>(key: string) => (isRecord(raw[key]) ? (raw[key] as T) : null)
  const destination = record<TransactionDetail["destination"]>("destination")
  return {
    ...item,
    total_minor: typeof raw.total_minor === "number" ? raw.total_minor : item.amount_minor + item.fee_minor,
    source: record("source"),
    destination: destination ? { ...destination, archived: destination.archived === true } : null,
    split: record("split"),
    salary_payment: record("salary_payment"),
    provider_reference: typeof raw.provider_reference === "string" ? raw.provider_reference : null,
    related_transaction: record("related_transaction"),
    status_detail: record("status_detail"),
    timeline: Array.isArray(raw.timeline) ? (raw.timeline as TransactionDetail["timeline"]) : [],
  }
}

/** Query string for the history filters; type and status repeat, and short searches are left out. */
export function filtersToParams(filters: TransactionFilters) {
  const params = new URLSearchParams()
  filters.type.forEach((type) => params.append("type", type))
  filters.status.forEach((status) => params.append("status", status))
  if (filters.wallet_id) params.set("wallet_id", filters.wallet_id)
  if (filters.beneficiary_id) params.set("beneficiary_id", filters.beneficiary_id)
  if (filters.from) params.set("from", filters.from)
  if (filters.to) params.set("to", filters.to)
  const q = filters.q?.trim()
  if (q && q.length >= 2) params.set("q", q)
  return params
}

/** GET /transactions: continues from `cursor`, or opens numbered page `page` (never both). */
export async function listTransactions(
  filters: TransactionFilters,
  cursor: string | null,
  limit: number,
  page?: number,
): Promise<TransactionPage> {
  const params = filtersToParams(filters)
  if (page) params.set("page", String(page))
  else if (cursor) params.set("cursor", cursor)
  params.set("limit", String(limit))
  const result = await api.get<{ items: Raw[]; next_cursor: string | null; total?: number }>(`/transactions?${params}`)
  const items = result.items.map(toListItem)
  return { items, next_cursor: result.next_cursor ?? null, total: typeof result.total === "number" ? result.total : items.length }
}

export async function getTransaction(transactionId: string): Promise<TransactionDetail> {
  return toDetail(await api.get<Raw>(`/transactions/${id(transactionId)}`))
}

export function getReceipt(transactionId: string) {
  return api.get<ReceiptData>(`/transactions/${id(transactionId)}/receipt`)
}

export const receiptPdfPath = (transactionId: string) => `/transactions/${id(transactionId)}/receipt.pdf`

export function statementPath(account: StatementAccount, from: string, to: string, format: StatementFormat) {
  return `/transactions/statement?${new URLSearchParams({ account, from, to, format })}`
}

const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

/** GET /transactions/{id}/trace. Lists the server leaves out are empty, not a crash. */
export async function getTransactionTrace(transactionId: string): Promise<TransactionTrace> {
  return toTrace(await api.get<Raw>(`/transactions/${id(transactionId)}/trace`))
}

/** A trace payload (customer or admin endpoint) with every list present. */
export function toTrace(raw: Raw): TransactionTrace {
  const payout = isRecord(raw.payout) ? (raw.payout as Raw) : null
  return {
    ...(raw as unknown as TransactionTrace),
    salary_payments: list(raw.salary_payments),
    execution: isRecord(raw.execution) ? (raw.execution as unknown as TransactionTrace["execution"]) : null,
    allocation: isRecord(raw.allocation) ? (raw.allocation as unknown as TransactionTrace["allocation"]) : null,
    rule: isRecord(raw.rule) ? (raw.rule as unknown as TransactionTrace["rule"]) : null,
    payout: payout
      ? { reference: String(payout.reference ?? ""), attempts: [...list<TraceAttempt>(payout.attempts)].sort((a, b) => a.attempt - b.attempt) }
      : null,
    ledger: list(raw.ledger),
    related_transaction: isRecord(raw.related_transaction)
      ? (raw.related_transaction as unknown as TransactionTrace["related_transaction"])
      : null,
    executions_fed: list(raw.executions_fed),
  }
}
