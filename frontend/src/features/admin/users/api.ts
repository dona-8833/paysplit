import { toExecutionDetail } from "@/features/splits/types"
import { toListItem, toTrace } from "@/features/transactions/api"
import type { TransactionFilters, TransactionPage } from "@/features/transactions/types"

import { adminApi } from "../lib/admin-api-client"
import { filtersToParams } from "../payins/api"
import type {
  AdminBeneficiary,
  AdminExecutionDetail,
  AdminExecutionSummary,
  AdminRule,
  AdminUserDetail,
  AdminWallet,
  CursorPage,
  UserFilters,
  UserPage,
} from "./schemas"
import type { SalaryPaymentRow } from "../salary-payments/schemas"

const user = (id: string) => `/admin/users/${encodeURIComponent(id)}`
const items = <T,>(raw: T[] | { items: T[] }): T[] => (Array.isArray(raw) ? raw : (raw?.items ?? []))

export const listUsers = (filters: UserFilters, cursor: string | null, limit = 20) =>
  adminApi.get<UserPage>(`/admin/users?${filtersToParams(filters, cursor, limit)}`)

/** One numbered page of the users list: the API pages by offset, so page N starts at (N - 1) × size. */
export const listUsersPage = (filters: UserFilters, page: number, size: number) =>
  listUsers(filters, page > 1 ? String((page - 1) * size) : null, size)

/** A customer's transactions as they see them, one numbered page at a time. */
export async function getUserTransactions(id: string, filters: TransactionFilters, page: number, limit: number): Promise<TransactionPage> {
  const params = new URLSearchParams()
  filters.type.forEach((type) => params.append("type", type))
  if (filters.wallet_id) params.set("wallet_id", filters.wallet_id)
  if (filters.beneficiary_id) params.set("beneficiary_id", filters.beneficiary_id)
  if (filters.q) params.set("q", filters.q)
  params.set("page", String(page))
  params.set("limit", String(limit))
  const result = await adminApi.get<{ items: Parameters<typeof toListItem>[0][]; next_cursor: string | null; total: number }>(
    `${user(id)}/transactions?${params}`,
  )
  return { items: result.items.map(toListItem), next_cursor: result.next_cursor, total: result.total }
}

export const getUser = (id: string) => adminApi.get<AdminUserDetail>(user(id))

/** POST …/kyc/recheck: asks the provider again; an approved user gets their salary account. */
export type KycRecheck = { kyc_status: string; kyc_status_label: string; changed: boolean; salary_account_status: string | null }
export const recheckUserKyc = (id: string) => adminApi.post<KycRecheck>(`${user(id)}/kyc/recheck`)

export const getUserSalaryPayments = (id: string, cursor: string | null) =>
  adminApi.get<CursorPage<SalaryPaymentRow>>(`${user(id)}/salary-payments?${filtersToParams({}, cursor)}`)

export const getUserWallets = async (id: string) =>
  items(await adminApi.get<AdminWallet[] | { items: AdminWallet[] }>(`${user(id)}/wallets?include_archived=true`))

export const getUserBeneficiaries = async (id: string) =>
  items(await adminApi.get<AdminBeneficiary[] | { items: AdminBeneficiary[] }>(`${user(id)}/beneficiaries?include_archived=true`))

export const getUserRules = async (id: string, status: string) =>
  items(await adminApi.get<AdminRule[] | { items: AdminRule[] }>(`${user(id)}/split-rules?status=${encodeURIComponent(status)}`))

export const getRuleExecutions = async (id: string, ruleId: string) =>
  items(
    await adminApi.get<AdminExecutionSummary[] | { items: AdminExecutionSummary[] }>(
      `${user(id)}/split-rules/${encodeURIComponent(ruleId)}/executions`,
    ),
  )

export const getUserExecutions = (id: string, cursor: string | null) =>
  adminApi.get<CursorPage<AdminExecutionSummary>>(`${user(id)}/executions?${filtersToParams({}, cursor)}`)

export async function getUserExecution(id: string, executionId: string): Promise<AdminExecutionDetail> {
  const raw = await adminApi.get<Record<string, unknown>>(`${user(id)}/executions/${encodeURIComponent(executionId)}`)
  const detail = toExecutionDetail(raw)
  return { ...(detail as unknown as AdminExecutionDetail), payin_run: (raw.payin_run as AdminExecutionDetail["payin_run"]) ?? null }
}

export const getUserTrace = async (id: string, transactionId: string) =>
  toTrace(await adminApi.get<Record<string, unknown>>(`${user(id)}/transactions/${encodeURIComponent(transactionId)}/trace`))
