import { api } from "@/lib/api-client"

import type {
  AdminBeneficiary,
  AdminMe,
  AdminOverview,
  AdminSalaryPayment,
  AdminSplitRule,
  AdminUserDetail,
  AdminUserProfile,
  AdminUserRow,
  AdminUserTransaction,
  AdminWallet,
  AdminWalletActivity,
  Page,
  TestSalaryCreditResult,
} from "./types"

export const ADMIN_PAGE_SIZE = 10

export type ListParams = { page: number; q?: string; filter?: string }

/** Query string for a page-numbered list; "all" and empty search are left out. */
export function listQuery({ page, q, filter }: ListParams, filterName: string) {
  const params = new URLSearchParams({ page: String(page), page_size: String(ADMIN_PAGE_SIZE) })
  if (q?.trim()) params.set("q", q.trim())
  if (filter && filter !== "all") params.set(filterName, filter)
  return params.toString()
}

const user = (id: string) => `/admin/users/${encodeURIComponent(id)}`

export const getAdminMe = () => api.get<AdminMe>("/admin/me")
export const getAdminOverview = () => api.get<AdminOverview>("/admin/overview")
export const getAdminUsers = (params: ListParams) => api.get<Page<AdminUserRow>>(`/admin/users?${listQuery(params, "kyc")}`)
export const getSalaryPayments = (params: ListParams) =>
  api.get<Page<AdminSalaryPayment>>(`/admin/salary-payments?${listQuery(params, "status")}`)
export const getAdminUser = (id: string) => api.get<AdminUserDetail>(user(id))
export const getUserTransactions = (id: string, params: ListParams) =>
  api.get<Page<AdminUserTransaction>>(`${user(id)}/transactions?${listQuery(params, "kind")}`)
export const getUserSplitRules = (id: string, params: ListParams) =>
  api.get<Page<AdminSplitRule>>(`${user(id)}/split-rules?${listQuery(params, "status")}`)
export const getUserWallets = (id: string) => api.get<AdminWallet[]>(`${user(id)}/wallets`)
export const getUserWalletActivity = (id: string, params: ListParams) =>
  api.get<Page<AdminWalletActivity>>(`${user(id)}/wallet-activity?${listQuery(params, "direction")}`)
export const getUserBeneficiaries = (id: string, params: ListParams) =>
  api.get<Page<AdminBeneficiary>>(`${user(id)}/beneficiaries?${listQuery(params, "status")}`)
export const getUserProfile = (id: string) => api.get<AdminUserProfile>(`${user(id)}/profile`)

export const createTestSalaryCredit = (id: string, amountMinor: number, idempotencyKey: string) =>
  api.post<TestSalaryCreditResult>(`${user(id)}/test-salary-credits`, { amount_minor: amountMinor }, { idempotencyKey })
