import { useEffect, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Navigate, Outlet, useLocation } from "react-router"

import { SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { InlineError } from "@/features/admin/components/AdminUi"
import { AdminSessionManager } from "@/features/admin/components/AdminSessionManager"
import { AdminStepUpProvider } from "@/features/admin/components/AdminStepUpProvider"
import { useAdminMe } from "@/features/admin/auth/hooks"
import { adminClient, useAdminSessionChecked, useAdminToken } from "@/features/admin/lib/admin-api-client"
import { handleAdminSessionLoss, signInPath } from "@/features/admin/lib/admin-session"

function FullPage({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center bg-[#f4f6f8] p-6 font-inter">{children}</div>
}

/**
 * Admin pages (FR-29). On first load the admin session is restored once from its own refresh
 * cookie, then GET /admin/me. No admin session goes to /admin/sign-in with the return path. A
 * customer signed into the customer app is not an admin session: they see the admin sign-in, and
 * their customer session is left alone. The backend is the security boundary; this only routes.
 */
export function RequireAdmin() {
  const token = useAdminToken()
  const checked = useAdminSessionChecked()
  const location = useLocation()
  const me = useAdminMe()
  const queryClient = useQueryClient()

  useEffect(() => handleAdminSessionLoss(queryClient), [queryClient])

  useEffect(() => {
    if (!token && !checked) void adminClient.restoreSession()
  }, [token, checked])

  if (!token) {
    if (!checked) {
      return (
        <FullPage>
          <SectionSkeleton label="Checking your admin session" lines={2} className="w-[320px]" />
        </FullPage>
      )
    }
    return <Navigate to={signInPath()} replace state={{ from: `${location.pathname}${location.search}` }} />
  }
  if (me.isPending) {
    return (
      <FullPage>
        <SectionSkeleton label="Loading the admin console" lines={2} className="w-[320px]" />
      </FullPage>
    )
  }
  if (me.isError) {
    return (
      <FullPage>
        <InlineError what="the admin console" error={me.error} onRetry={() => void me.refetch()} />
      </FullPage>
    )
  }
  return (
    <AdminStepUpProvider>
      <AdminSessionManager me={me.data} />
      <Outlet />
    </AdminStepUpProvider>
  )
}
