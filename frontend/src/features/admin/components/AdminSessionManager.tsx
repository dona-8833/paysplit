import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { AlertDialog } from "radix-ui"

import { Button } from "@/components/ui/button"

import type { AdminMe } from "../auth/schemas"
import { adminClient } from "../lib/admin-api-client"
import { lastActivity, onActivity, recordActivity, rememberIdleTimeout, signOutAdmin } from "../lib/admin-session"
import { clock } from "../lib/format"

/** The warning shows this long before the idle sign-out. */
const WARNING_SECONDS = 120

/**
 * Idle timeout and absolute expiry (FR-29). Pointer, keyboard and the tab becoming visible count as
 * activity; activity in another tab counts too (BroadcastChannel). Two minutes before the idle limit
 * an alert dialog counts down; at zero the admin is signed out.
 */
export function AdminSessionManager({ me }: { me: AdminMe }) {
  const queryClient = useQueryClient()
  const idleSeconds = me.session.idle_timeout_seconds
  const absoluteAt = Date.parse(me.session.absolute_expires_at)
  const [now, setNow] = useState(() => Date.now())
  const [lastAt, setLastAt] = useState(lastActivity)
  const [staying, setStaying] = useState(false)
  const remaining = idleSeconds - (now - lastAt) / 1000
  const warning = remaining <= WARNING_SECONDS
  const warningRef = useRef(warning)
  useEffect(() => {
    warningRef.current = warning
  }, [warning])

  useEffect(() => rememberIdleTimeout(idleSeconds), [idleSeconds])
  useEffect(() => onActivity(() => setLastAt(lastActivity())), [])

  useEffect(() => {
    // While the warning is up, only "Stay signed in" (or another tab) keeps the session.
    const onLocal = () => {
      if (!warningRef.current) recordActivity()
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") onLocal()
    }
    window.addEventListener("pointerdown", onLocal, { passive: true })
    window.addEventListener("keydown", onLocal)
    document.addEventListener("visibilitychange", onVisible)
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => {
      window.removeEventListener("pointerdown", onLocal)
      window.removeEventListener("keydown", onLocal)
      document.removeEventListener("visibilitychange", onVisible)
      window.clearInterval(timer)
    }
  }, [])

  const absoluteOver = Number.isFinite(absoluteAt) && now >= absoluteAt
  const idleOver = remaining <= 0
  useEffect(() => {
    if (absoluteOver) void signOutAdmin(queryClient, "expired")
    else if (idleOver) void signOutAdmin(queryClient, "idle")
  }, [absoluteOver, idleOver, queryClient])

  async function stay() {
    setStaying(true)
    try {
      const session = await adminClient.refreshAccessToken()
      if (session) recordActivity()
    } catch {
      // Offline: the countdown carries on and the admin can try again.
    } finally {
      setStaying(false)
    }
  }

  if (!warning || idleOver || absoluteOver) return null
  return (
    <AlertDialog.Root open>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[80] bg-[rgb(0_0_0/40%)] backdrop-blur-[4px]" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-[81] flex w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-[20px] bg-[#fff] p-6 font-inter shadow-ui-xl">
          <AlertDialog.Title className="text-xl leading-7 font-medium text-[#171918]">Are you still there?</AlertDialog.Title>
          <AlertDialog.Description className="text-sm leading-5 text-[#555653]">
            You&apos;ll be signed out in <span className="font-medium tabular-nums text-[#171918]">{clock(remaining)}</span> for your security.
          </AlertDialog.Description>
          <div className="flex flex-col gap-2 sm:flex-row">
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="light-outline" className="h-11 rounded-[12px] sm:flex-1" onClick={() => void signOutAdmin(queryClient, "signed_out")}>
                Sign out
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button
                type="button"
                variant="brand"
                className="h-11 rounded-[12px] sm:flex-1"
                disabled={staying}
                onClick={(event) => {
                  event.preventDefault()
                  void stay()
                }}
              >
                {staying ? "Keeping you signed in…" : "Stay signed in"}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
