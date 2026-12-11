import { useInfiniteQuery, useQuery } from "@tanstack/react-query"

import { useAdminToken } from "../lib/admin-api-client"
import { adminKeys } from "../lib/keys"
import { getAdminActivity, getAdminMe } from "./api"

/** GET /admin/me, once there is an admin token. */
export function useAdminMe() {
  const token = useAdminToken()
  return useQuery({ queryKey: adminKeys.me, queryFn: getAdminMe, enabled: Boolean(token), retry: false, staleTime: 5 * 60_000 })
}

/** GET /admin/me/activity with Load more. */
export function useAdminActivity() {
  return useInfiniteQuery({
    queryKey: adminKeys.activity,
    queryFn: ({ pageParam }) => getAdminActivity(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
  })
}
