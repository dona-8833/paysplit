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
 * Lets signed-in users through. After a reload the access token is gone from memory, so it asks
 * the server to restore the session from the refresh cookie in the background and renders the
 * page meanwhile (its data requests wait for the token). Only if that check finds no session does
 * it send people to log in (and back here afterwards).
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const token = useAccessToken()
  const checked = useSessionChecked()
  const location = useLocation()

  useEffect(() => {
    if (!token && !checked) void restoreSession()
  }, [token, checked])

  if (token || !checked) return <>{children ?? <Outlet />}</>
  const state: LoginState = { from: `${location.pathname}${location.search}` }
  return <Navigate to="/login" replace state={state} />
}
