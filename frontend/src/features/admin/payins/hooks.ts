import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { adminKeys } from "../lib/keys"
import { cancelPayin, checkPayin, getPayin, getPayinPreview, getPayinReview, listPayins, splitPayin, startPayin } from "./api"
import { isRunActive, type PayinFilters, type PayinRunDetail } from "./schemas"

export const RUN_POLL_MS = 5_000

export function usePayins(filters: PayinFilters) {
  return useInfiniteQuery({
    queryKey: adminKeys.payins(filters),
    queryFn: ({ pageParam }) => listPayins(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
  })
}

/** A run, refetched every 5 s while it is still moving and the tab is visible. */
export function usePayin(id: string) {
  return useQuery({
    queryKey: adminKeys.payin(id),
    queryFn: () => getPayin(id),
    refetchInterval: (query) => (query.state.data && isRunActive(query.state.data.overall_status) ? RUN_POLL_MS : false),
    refetchIntervalInBackground: false,
  })
}

export function usePayinReview(userId: string | null) {
  return useQuery({ queryKey: adminKeys.payinReview(userId ?? ""), queryFn: () => getPayinReview(userId!), enabled: Boolean(userId) })
}

export function usePayinPreview(userId: string | null, amountMinor: number | null) {
  return useQuery({
    queryKey: adminKeys.payinPreview(userId ?? "", amountMinor ?? 0),
    queryFn: () => getPayinPreview(userId!, amountMinor!),
    enabled: Boolean(userId) && Boolean(amountMinor),
    placeholderData: keepPreviousData,
    retry: false,
  })
}

/** Run actions return the updated run: store it, and refresh the lists and the overview. */
function useRunAction<V>(id: string, fn: (variables: V) => Promise<PayinRunDetail>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ["admin", "payins", id, "action"],
    mutationFn: fn,
    onSuccess: (run) => queryClient.setQueryData(adminKeys.payin(id), run),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "payins", "list"] })
      void queryClient.invalidateQueries({ queryKey: adminKeys.overview })
    },
  })
}

export const useCheckPayin = (id: string) => useRunAction(id, () => checkPayin(id))
export const useCancelPayin = (id: string) => useRunAction(id, () => cancelPayin(id))
export const useSplitPayin = (id: string) => useRunAction(id, (key: string) => splitPayin(id, key))

export function useStartPayin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ["admin", "payins", "start"],
    mutationFn: ({ body, key }: { body: { user_id: string; amount_minor: number; note?: string }; key: string }) => startPayin(body, key),
    onSuccess: (run) => queryClient.setQueryData(adminKeys.payin(run.id), run),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "payins", "list"] })
      void queryClient.invalidateQueries({ queryKey: adminKeys.overview })
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] })
    },
  })
}
