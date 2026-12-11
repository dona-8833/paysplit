import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query"

import { adminKeys } from "../lib/keys"
import { getSalaryPayment, listSalaryPayments } from "./api"
import type { SalaryPaymentFilters } from "./schemas"

export function useSalaryPayments(filters: SalaryPaymentFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: adminKeys.salaryPayments(filters),
    queryFn: ({ pageParam }) => listSalaryPayments(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    placeholderData: keepPreviousData,
    enabled,
  })
}

export const useSalaryPayment = (id: string) =>
  useQuery({ queryKey: adminKeys.salaryPayment(id), queryFn: () => getSalaryPayment(id), retry: false })
