import { useEffect, type ReactNode } from "react"
import { Link, Navigate, Outlet, useLocation } from "react-router"

import { Button } from "@/components/ui/button"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { useAccessToken, useLogout, useSessionChecked } from "@/features/auth/hooks"
import { restoreSession } from "@/lib/api-client"
import { FORBIDDEN_MESSAGE } from "@/lib/errors"

import { useAdminMe, isNotAdmin } from "./hooks"
import { ADMIN_LOGIN_PATH, type AdminLoginState } from "./paths"

function FullPage({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center bg-[#fbfdff] p-6 font-inter">{children}</div>
}

/** Signed in, but not as an admin: say so, without hinting at what the admin area holds. */
function NotAdmin() {
  const logout = useLogout()
  return (
    <FullPage>
      <div role="alert" className="flex max-w-[420px] flex-col items-center gap-4 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-8 text-center">
        <p className="text-lg leading-6 text-[#171918]">{FORBIDDEN_MESSAGE}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild variant="light-outline" className="h-10 rounded-[12px] px-4">
            <Link to="/dashboard">Go to your dashboard</Link>
          </Button>
          <Button type="button" variant="brand" className="h-10 rounded-[12px] px-4" onClick={() => logout.mutate()}>
            Sign out
          </Button>
        </div>
      </div>
    </FullPage>
  )
}

/**
 * Admin pages: a session (restored from the refresh cookie after a reload), then GET /admin/me.
 * No session goes to the admin sign-in; a non-admin session sees a plain refusal.
 */
export function RequireAdmin() {
  const token = useAccessToken()
  const checked = useSessionChecked()
  const location = useLocation()
  const me = useAdminMe()

  useEffect(() => {
    if (!token && !checked) void restoreSession()
  }, [token, checked])

  if (!token) {
    if (!checked) return <FullPage><SectionSkeleton label="Checking your session" lines={2} className="w-[320px]" /></FullPage>
    const state: AdminLoginState = { from: `${location.pathname}${location.search}` }
    return <Navigate to={ADMIN_LOGIN_PATH} replace state={state} />
  }
  if (me.isPending) return <FullPage><SectionSkeleton label="Loading the admin console" lines={2} className="w-[320px]" /></FullPage>
  if (me.isError) {
    if (isNotAdmin(me.error)) return <NotAdmin />
    return (
      <FullPage>
        <SectionError what="the admin console" onRetry={() => void me.refetch()} />
      </FullPage>
    )
  }
  return <Outlet />
}
