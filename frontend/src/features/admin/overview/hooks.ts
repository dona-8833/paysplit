import { useQuery } from "@tanstack/react-query"

import { useAdminToken } from "../lib/admin-api-client"
import { adminKeys } from "../lib/keys"
import { usePermission } from "../lib/permissions"
import { getOverview } from "./api"

export function useOverview() {
  return useQuery({ queryKey: adminKeys.overview, queryFn: getOverview })
}

/**
 * The environment label ("Paystack test mode", "Fake provider") for the header badge. It comes from
 * the overview and doesn't change during a session, so the first answer is kept.
 */
export function useEnvironmentLabel() {
  const allowed = usePermission("overview_read")
  const token = useAdminToken()
  const query = useQuery({
    queryKey: adminKeys.overview,
    queryFn: getOverview,
    enabled: allowed && Boolean(token),
    staleTime: Infinity,
    select: (data) => data.environment.label,
  })
  return query.data ?? null
}
