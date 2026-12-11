import { StatusBadge, type BadgeTone } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { formatDateTime } from "@/lib/format"

import { useNotificationLog } from "../hooks"
import type { NotificationStatus } from "../types"

const STATUSES: Record<string, { tone: BadgeTone; label: string }> = {
  sent: { tone: "success", label: "Sent" },
  queued: { tone: "pending", label: "Queued" },
  failed: { tone: "danger", label: "Failed" },
  suppressed: { tone: "neutral", label: "Turned off" },
}

function notificationStatus(status: NotificationStatus) {
  return STATUSES[status] ?? { tone: "neutral" as const, label: status.charAt(0).toUpperCase() + status.slice(1) }
}

const CHANNEL_LABELS: Record<string, string> = { email: "Email", push: "Push", sms: "SMS" }

/** GET /me/notifications: what PaySplit sent lately, newest first, with Load more. Times in WAT. */
export function RecentNotifications() {
  const log = useNotificationLog()

  if (log.isPending) return <SectionSkeleton label="Loading recent notifications" lines={3} className="px-5 py-3" />
  if (log.isError) return <SectionError what="your recent notifications" onRetry={() => void log.refetch()} className="px-5 py-3" />

  const items = log.data.pages.flatMap((page) => page.items)
  if (items.length === 0) return <p className="px-5 py-3 font-inter text-sm leading-5 text-[#727272]">No notifications yet.</p>

  return (
    <div className="flex flex-col font-inter">
      <ul aria-label="Recent notifications" className="flex flex-col">
        {items.map((item) => {
          const status = notificationStatus(item.status)
          return (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[#f3f3f3] px-5 py-3 last:border-b-0">
              <div className="flex min-w-0 flex-col">
                <span className="text-sm leading-5 text-[#171918]">{item.type_label}</span>
                <span className="text-xs leading-4 text-[#727272]">
                  {CHANNEL_LABELS[item.channel] ?? item.channel} · {formatDateTime(item.created_at, { withZone: true })}
                </span>
              </div>
              <StatusBadge tone={status.tone} label={status.label} />
            </li>
          )
        })}
      </ul>
      {log.hasNextPage && (
        <Button
          type="button"
          variant="light-outline"
          className="mx-5 mt-2 self-start"
          disabled={log.isFetchingNextPage}
          onClick={() => void log.fetchNextPage()}
        >
          {log.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
      {log.isFetchNextPageError && (
        <p role="alert" className="px-5 pt-2 text-sm leading-5 text-destructive">
          We couldn&apos;t load more. Try again.
        </p>
      )}
    </div>
  )
}
