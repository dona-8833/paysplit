import { useEffect, useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { useAccessToken } from "@/features/auth/hooks"
import { isApiError } from "@/lib/api-client"

import {
  createTestSalaryCredit,
  getAdminMe,
  getAdminOverview,
  getAdminUser,
  getAdminUsers,
  getSalaryPayments,
  getUserBeneficiaries,
  getUserProfile,
  getUserSplitRules,
  getUserTransactions,
  getUserWalletActivity,
  getUserWallets,
  type ListParams,
} from "./api"

/** Every admin query lives under ["admin"], so signing out (queryClient.clear) drops them all. */
export const adminKeys = {
  all: ["admin"] as const,
  me: ["admin", "me"] as const,
  overview: ["admin", "overview"] as const,
  users: (params: ListParams) => ["admin", "users", "list", params] as const,
  salaryPayments: (params: ListParams) => ["admin", "salary-payments", params] as const,
  user: (id: string) => ["admin", "users", id] as const,
  userPart: (id: string, part: string, params?: ListParams) => ["admin", "users", id, part, params ?? {}] as const,
}

/** 403 from an admin endpoint: signed in, but not as an admin. */
export function isNotAdmin(error: unknown) {
  return isApiError(error) && error.status === 403
}

/** Waits `delay` ms after the last change, so typing doesn't send a request per key. */
export function useDebouncedValue<T>(value: T, delay = 300) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}

/** Page, search and filter for a table that isn't the page's main one (kept in component state). */
export function useListState<F extends string>(defaultFilter: F) {
  const [page, setPage] = useState(1)
  const [query, setQueryState] = useState("")
  const [filter, setFilterState] = useState<F>(defaultFilter)
  return {
    page,
    query,
    filter,
    setPage,
    setQuery: (value: string) => {
      setQueryState(value)
      setPage(1)
    },
    setFilter: (value: F) => {
      setFilterState(value)
      setPage(1)
    },
  }
}

export function useAdminMe() {
  const token = useAccessToken()
  return useQuery({ queryKey: adminKeys.me, queryFn: getAdminMe, enabled: Boolean(token), retry: false, staleTime: 5 * 60_000 })
}

export function useAdminOverview() {
  return useQuery({ queryKey: adminKeys.overview, queryFn: getAdminOverview })
}

const list = { placeholderData: keepPreviousData }

export function useAdminUsers(params: ListParams) {
  return useQuery({ queryKey: adminKeys.users(params), queryFn: () => getAdminUsers(params), ...list })
}

export function useSalaryPayments(params: ListParams) {
  return useQuery({ queryKey: adminKeys.salaryPayments(params), queryFn: () => getSalaryPayments(params), ...list })
}

export function useAdminUser(id: string) {
  return useQuery({ queryKey: adminKeys.user(id), queryFn: () => getAdminUser(id) })
}

export function useUserTransactions(id: string, params: ListParams) {
  return useQuery({ queryKey: adminKeys.userPart(id, "transactions", params), queryFn: () => getUserTransactions(id, params), ...list })
}

export function useUserSplitRules(id: string, params: ListParams) {
  return useQuery({ queryKey: adminKeys.userPart(id, "split-rules", params), queryFn: () => getUserSplitRules(id, params), ...list })
}

export function useUserWallets(id: string) {
  return useQuery({ queryKey: adminKeys.userPart(id, "wallets"), queryFn: () => getUserWallets(id) })
}

export function useUserWalletActivity(id: string, params: ListParams) {
  return useQuery({
    queryKey: adminKeys.userPart(id, "wallet-activity", params),
    queryFn: () => getUserWalletActivity(id, params),
    ...list,
  })
}

export function useUserBeneficiaries(id: string, params: ListParams) {
  return useQuery({
    queryKey: adminKeys.userPart(id, "beneficiaries", params),
    queryFn: () => getUserBeneficiaries(id, params),
    ...list,
  })
}

export function useUserProfile(id: string) {
  return useQuery({ queryKey: adminKeys.userPart(id, "profile"), queryFn: () => getUserProfile(id) })
}

/** Test mode only: credits a simulated salary. Refreshes the user lists and totals afterwards. */
export function useTestSalaryCredit() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, amountMinor, idempotencyKey }: { userId: string; amountMinor: number; idempotencyKey: string }) =>
      createTestSalaryCredit(userId, amountMinor, idempotencyKey),
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  })
}
