import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { adminKeys } from "../lib/keys"
import {
  getRuleExecutions,
  getUser,
  getUserBeneficiaries,
  getUserExecution,
  getUserExecutions,
  getUserRules,
  getUserSalaryPayments,
  getUserWallets,
  listUsers,
  recheckUserKyc,
} from "./api"
import type { UserFilters } from "./schemas"

export function useUsers(filters: UserFilters) {
  return useInfiniteQuery({
    queryKey: adminKeys.users(filters),
    queryFn: ({ pageParam }) => listUsers(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    placeholderData: keepPreviousData,
  })
}

/** Search-as-you-type for pickers: 2+ characters, a short list. */
export function useUserSearch(q: string, extra: UserFilters = {}) {
  const term = q.trim()
  return useQuery({
    queryKey: adminKeys.users({ picker: true, q: term, ...extra }),
    queryFn: () => listUsers({ q: term, ...extra }, null, 8),
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
  })
}

export const useUser = (id: string) => useQuery({ queryKey: adminKeys.user(id), queryFn: () => getUser(id), retry: false })

export function useUserSalaryPayments(id: string) {
  return useInfiniteQuery({
    queryKey: adminKeys.userPart(id, "salary-payments"),
    queryFn: ({ pageParam }) => getUserSalaryPayments(id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
  })
}

export const useUserWallets = (id: string) => useQuery({ queryKey: adminKeys.userPart(id, "wallets"), queryFn: () => getUserWallets(id) })

export const useUserBeneficiaries = (id: string) =>
  useQuery({ queryKey: adminKeys.userPart(id, "beneficiaries"), queryFn: () => getUserBeneficiaries(id) })

export const useUserRules = (id: string, status: string) =>
  useQuery({ queryKey: adminKeys.userPart(id, "split-rules", { status }), queryFn: () => getUserRules(id, status), placeholderData: keepPreviousData })

export const useRuleExecutions = (id: string, ruleId: string, open: boolean) =>
  useQuery({ queryKey: adminKeys.userPart(id, "rule-executions", { ruleId }), queryFn: () => getRuleExecutions(id, ruleId), enabled: open })

export function useUserExecutions(id: string) {
  return useInfiniteQuery({
    queryKey: adminKeys.userPart(id, "executions"),
    queryFn: ({ pageParam }) => getUserExecutions(id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
  })
}

export const useUserExecution = (id: string, executionId: string) =>
  useQuery({ queryKey: adminKeys.execution(id, executionId), queryFn: () => getUserExecution(id, executionId), retry: false })

/** "Check KYC approval": refreshes the user (status, salary account) afterwards. */
export function useRecheckUserKyc(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => recheckUserKyc(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.user(id) }),
  })
}
