import { useEffect, type ReactNode } from "react"
import { QueryClientProvider } from "@tanstack/react-query"

import { clearOnSessionLost, syncRefreshedSessions } from "@/features/auth/hooks"
import { handleActionRestrictions } from "@/features/onboarding/restrictions"
import { queryClient } from "@/lib/query-client"

type ProvidersProps = {
  children: ReactNode
}

export function Providers({ children }: ProvidersProps) {
  // 403 ACTION_RESTRICTED anywhere: refresh onboarding state and explain it in a toast.
  useEffect(() => handleActionRestrictions(queryClient), [])
  // Silent refreshes return the user too: keep the cached profile current.
  useEffect(() => syncRefreshedSessions(queryClient), [])
  // A 401 that refreshing couldn't fix: nothing of the old session stays in memory.
  useEffect(() => clearOnSessionLost(queryClient), [])

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
