import { useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import { useAccessToken } from "@/features/auth/hooks"
import { invalidateOnboarding, newIdempotencyKey } from "@/features/onboarding/hooks"
import { salaryAccountKey } from "@/features/salary-account/hooks"

import {
  createBeneficiary,
  createWallet,
  deleteBeneficiary,
  deleteWallet,
  getBeneficiary,
  getMoveQuote,
  getTransfers,
  getWallet,
  getWalletActivity,
  listBanks,
  listBeneficiaries,
  listWallets,
  moveToSalary,
  updateBeneficiary,
  updateWallet,
} from "./api"
import type { BeneficiaryInput, BeneficiaryPatch, Page, WalletInput } from "./types"

export const walletsKey = ["wallets"] as const
export const walletKey = (id: string) => ["wallets", id] as const
export const walletActivityKey = (id: string) => ["wallets", id, "activity"] as const
export const beneficiariesKey = ["beneficiaries"] as const
export const beneficiaryKey = (id: string) => ["beneficiaries", id] as const
export const transfersKey = (id: string) => ["beneficiaries", id, "transfers"] as const
export const banksKey = ["banks"] as const

const ONE_DAY = 24 * 60 * 60_000
export const HISTORY_PAGE_SIZE = 10

function useSignedIn() {
  return Boolean(useAccessToken())
}

export function useWallets() {
  return useQuery({ queryKey: walletsKey, queryFn: listWallets, enabled: useSignedIn() })
}

export function useWallet(id: string | undefined) {
  return useQuery({ queryKey: walletKey(id ?? ""), queryFn: () => getWallet(id!), enabled: useSignedIn() && Boolean(id) })
}

export function useBeneficiaries() {
  return useQuery({ queryKey: beneficiariesKey, queryFn: listBeneficiaries, enabled: useSignedIn() })
}

export function useBeneficiary(id: string | undefined) {
  return useQuery({
    queryKey: beneficiaryKey(id ?? ""),
    queryFn: () => getBeneficiary(id!),
    enabled: useSignedIn() && Boolean(id),
  })
}

export function useBanks() {
  return useQuery({ queryKey: banksKey, queryFn: listBanks, staleTime: ONE_DAY, gcTime: ONE_DAY, enabled: useSignedIn() })
}

/**
 * Cursor pagination for histories: remembers the cursors of the pages already seen so Previous
 * works, and keeps the last page on screen while the next one loads.
 */
function useCursorPages<T>(baseKey: readonly unknown[], fetchPage: (cursor: string | null) => Promise<Page<T>>, enabled: boolean) {
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const index = cursors.length - 1
  const query = useQuery({
    queryKey: [...baseKey, { cursor: cursors[index] }],
    queryFn: () => fetchPage(cursors[index]),
    enabled,
    placeholderData: keepPreviousData,
  })
  const nextCursor = query.data?.next_cursor ?? null
  return {
    ...query,
    page: index + 1,
    hasNext: Boolean(nextCursor) && !query.isPlaceholderData,
    hasPrevious: index > 0,
    next: () => nextCursor && setCursors((current) => [...current, nextCursor]),
    previous: () => setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current)),
  }
}

export function useWalletActivity(id: string) {
  return useCursorPages(walletActivityKey(id), (cursor) => getWalletActivity(id, cursor, HISTORY_PAGE_SIZE), useSignedIn())
}

export function useTransfers(id: string) {
  return useCursorPages(transfersKey(id), (cursor) => getTransfers(id, cursor, HISTORY_PAGE_SIZE), useSignedIn())
}

// Mutations

function invalidateWallets(queryClient: QueryClient, id?: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: walletsKey, exact: !id }),
    id ? queryClient.invalidateQueries({ queryKey: walletKey(id) }) : null,
    invalidateOnboarding(queryClient),
  ])
}

export function useCreateWallet() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: WalletInput) => createWallet(body),
    onSuccess: (wallet) => {
      queryClient.setQueryData(walletKey(wallet.id), wallet)
      return invalidateWallets(queryClient)
    },
  })
}

export function useUpdateWallet(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: Partial<WalletInput>) => updateWallet(id, body),
    onSuccess: (wallet) => {
      queryClient.setQueryData(walletKey(id), wallet)
      return invalidateWallets(queryClient, id)
    },
  })
}

export function useDeleteWallet(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (deleteRule: boolean) => deleteWallet(id, deleteRule),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: walletKey(id) })
      await invalidateWallets(queryClient)
    },
  })
}

export function useMoveQuote(id: string) {
  return useMutation({ mutationFn: (amountMinor: number) => getMoveQuote(id, amountMinor) })
}

/**
 * POST /wallets/{id}/move-to-salary. The caller makes the key when the confirmation step opens
 * and passes the same one to every retry of that confirmation.
 */
export function useMoveToSalary(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ amountMinor, idempotencyKey }: { amountMinor: number; idempotencyKey: string }) =>
      moveToSalary(id, amountMinor, idempotencyKey),
    onSuccess: () =>
      Promise.all([
        invalidateWallets(queryClient, id),
        queryClient.invalidateQueries({ queryKey: salaryAccountKey }),
      ]),
  })
}

export { newIdempotencyKey }

function invalidateBeneficiaries(queryClient: QueryClient, id?: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: beneficiariesKey, exact: !id }),
    id ? queryClient.invalidateQueries({ queryKey: beneficiaryKey(id) }) : null,
    invalidateOnboarding(queryClient),
  ])
}

export function useCreateBeneficiary() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: BeneficiaryInput) => createBeneficiary(body),
    // The account number is in the variables: don't keep them once nothing observes the mutation.
    gcTime: 0,
    onSuccess: (person) => {
      queryClient.setQueryData(beneficiaryKey(person.id), person)
      return invalidateBeneficiaries(queryClient)
    },
  })
}

export function useUpdateBeneficiary(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: BeneficiaryPatch) => updateBeneficiary(id, body),
    gcTime: 0,
    onSuccess: (person) => {
      queryClient.setQueryData(beneficiaryKey(id), person)
      return invalidateBeneficiaries(queryClient, id)
    },
  })
}

export function useDeleteBeneficiary(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (deleteRule: boolean) => deleteBeneficiary(id, deleteRule),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: beneficiaryKey(id) })
      await invalidateBeneficiaries(queryClient)
    },
  })
}
