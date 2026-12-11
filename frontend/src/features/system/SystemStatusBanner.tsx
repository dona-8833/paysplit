import { Clock } from "lucide-react"

import { useSystemStatus } from "./hooks"

const DEFAULT_MESSAGE = "Transfers to banks are taking longer than usual. Your money is safe and we won't pay twice."

/**
 * Shown in AppShell under the closure banner while payouts are delayed. Not dismissible: it goes
 * away by itself when the status returns to ok. Only on the pages that watch the status.
 */
export function SystemStatusBanner() {
  const status = useSystemStatus()
  const payouts = status.data?.payouts
  const delayed = status.enabled && payouts?.state === "delayed"
  return (
    <div role="status" aria-live="polite" className="w-full empty:hidden">
      {delayed && (
        <div className="flex w-full items-start justify-center gap-2 bg-[#fff6e5] px-4 py-3 font-inter text-sm leading-5 text-[#5c3d0c]">
          <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#8a5a12]" />
          <p>{payouts.message ?? DEFAULT_MESSAGE}</p>
        </div>
      )}
    </div>
  )
}
