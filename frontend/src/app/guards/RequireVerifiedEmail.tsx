import { useEffect, type ReactNode } from "react"
import { Navigate, Outlet } from "react-router"

import { Button } from "@/components/ui/button"
import { useMe } from "@/features/auth/hooks"
import type { VerifyEmailState } from "@/features/auth/schemas"
import { clearAccessToken, isApiError } from "@/lib/api-client"

type RequireVerifiedEmailProps = {
  /** Omit to use as a layout route (renders the matched child route). */
  children?: ReactNode
}

/**
 * FR-01: no profile setup until the email is verified. Use inside RequireAuth.
 * Unverified users go back to the verify-email step for their address.
 */
export function RequireVerifiedEmail({ children }: RequireVerifiedEmailProps) {
  const me = useMe()
  const unauthorized = isApiError(me.error) && me.error.status === 401

  useEffect(() => {
    // The token was rejected (expired or revoked): drop it so RequireAuth sends the user to log in.
    if (unauthorized) clearAccessToken()
  }, [unauthorized])

  // While the account loads (including a reload's background session check), show the page:
  // its own data waits for the token, and unverified users are redirected once we know.
  if (me.isPending || unauthorized) return <>{children ?? <Outlet />}</>

  if (me.isError) {
    return (
      <div role="alert" className="flex w-full flex-col items-center gap-4 px-4 py-16 text-center">
        <p className="text-sm text-ink-700">We couldn&apos;t load your account. Please try again.</p>
        <Button type="button" variant="brand" onClick={() => void me.refetch()}>
          Try again
        </Button>
      </div>
    )
  }

  if (!me.data.email_verified) {
    const state: VerifyEmailState = {
      email: me.data.email,
      firstName: me.data.first_name,
      lastName: me.data.last_name,
    }
    return <Navigate to="/verify-email" replace state={state} />
  }

  return <>{children ?? <Outlet />}</>
}
