import { useEffect, type ReactNode } from "react"
import { Navigate, Outlet, useLocation } from "react-router"

import { useAccessToken, useSessionChecked } from "@/features/auth/hooks"
import type { LoginState } from "@/features/auth/schemas"
import { restoreSession } from "@/lib/api-client"

type RequireAuthProps = {
  /** Omit to use as a layout route (renders the matched child route). */
  children?: ReactNode
}

/**
 * Lets signed-in users through. After a reload the access token is gone from memory, so it first
 * asks the server to restore the session from the refresh cookie; only then, if there's still no
 * token, it sends people to log in (and back here afterwards).
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const token = useAccessToken()
  const checked = useSessionChecked()
  const location = useLocation()

  useEffect(() => {
    if (!token && !checked) void restoreSession()
  }, [token, checked])

  if (token) return <>{children ?? <Outlet />}</>
  if (!checked) {
    return (
      <p role="status" className="w-full px-4 py-16 text-center text-sm text-ink-600">
        Checking your session…
      </p>
    )
  }
  const state: LoginState = { from: `${location.pathname}${location.search}` }
  return <Navigate to="/login" replace state={state} />
}
