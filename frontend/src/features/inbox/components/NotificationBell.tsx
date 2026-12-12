import { useNavigate } from "react-router"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { CornerDialog, CornerDialogClose, CornerDialogTitle } from "@/components/ui/corner-dialog"
import { useTimeZone } from "@/features/onboarding/hooks"

import { useInbox, useMarkRead, useNotificationsPanel } from "../hooks"
import { arrivedAgo } from "../time"
import type { InboxItem } from "../types"

/** "9+" past nine, so the badge stays a dot-sized pill. */
function badgeText(count: number) {
  return count > 9 ? "9+" : String(count)
}

/** Header bell: the unread count as a badge; opens the notifications panel. */
export function NotificationBell() {
  const { unread } = useInbox()
  const { open, setOpen } = useNotificationsPanel()
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => setOpen(true)}
        className="relative flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-[#e4e4e4] hover:bg-[#f5f5f5]"
      >
        <img src="/images/app/notification.svg" alt="" width={24} height={24} className="block size-5" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#d92d20] px-1 text-[11px] leading-none font-semibold text-[#fff] ring-2 ring-[#fff]"
          >
            {badgeText(unread)}
          </span>
        )}
      </button>
      <NotificationsPanel open={open} onClose={() => setOpen(false)} />
    </>
  )
}

function NotificationsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const inbox = useInbox()
  const markRead = useMarkRead()
  const navigate = useNavigate()
  const timeZone = useTimeZone() ?? "Africa/Lagos"

  function openItem(item: InboxItem) {
    if (!item.read) markRead.mutate(item.id)
    if (item.link) {
      onClose()
      navigate(item.link)
    }
  }

  let body
  if (inbox.isPending) body = <p className="px-6 py-8 text-center text-sm text-[#727272]">Loading notifications…</p>
  else if (inbox.isError) {
    body = (
      <div className="flex flex-col items-center gap-3 px-6 py-8 text-center text-sm text-[#727272]">
        We couldn&apos;t load your notifications.
        <Button variant="light-outline" size="sm" onClick={() => void inbox.refetch()}>
          Try again
        </Button>
      </div>
    )
  } else if (inbox.items.length === 0) {
    body = (
      <p className="px-6 py-10 text-center text-sm leading-5 text-[#727272]">
        No notifications yet. We&apos;ll let you know when your salary arrives or is split.
      </p>
    )
  } else {
    body = (
      <ul aria-label="Notifications" className="flex flex-col">
        {inbox.items.map((item) => (
          <li key={item.id} className="border-b border-[#f3f3f3] last:border-b-0">
            <button
              type="button"
              onClick={() => openItem(item)}
              className={cn(
                "flex w-full items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-[#f7f9fc] sm:px-6",
                !item.read && "bg-[#f3f8ff]",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("mt-1.5 size-2 shrink-0 rounded-full", item.read ? "bg-transparent" : "bg-blue-500")}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-baseline justify-between gap-3">
                  <span className={cn("text-sm leading-5 text-[#171918]", !item.read && "font-semibold")}>
                    {item.title}
                    {!item.read && <span className="sr-only"> (unread)</span>}
                  </span>
                  <time dateTime={item.created_at} className="shrink-0 text-xs leading-4 text-[#8d8d8d]">
                    {arrivedAgo(item.created_at, new Date(), timeZone)}
                  </time>
                </span>
                {item.message && <span className="text-sm leading-5 text-[#555653]">{item.message}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <CornerDialog open={open} onClose={onClose} width={420} className="flex flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[#e4e4e4] bg-[#fff] px-4 pt-5 pb-4 sm:gap-3 sm:px-6">
        <CornerDialogTitle className="flex-1 text-lg leading-7 font-semibold">Notifications</CornerDialogTitle>
        {inbox.unread > 0 && (
          <button
            type="button"
            onClick={() => markRead.mutate("all")}
            className="text-sm leading-5 font-medium whitespace-nowrap text-blue-500 hover:underline"
          >
            Mark all as read
          </button>
        )}
        <CornerDialogClose
          aria-label="Close"
          className="flex shrink-0 rounded-[8px] p-1.5 transition-colors hover:bg-ink-200/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <img src="/images/auth/x-close.svg" alt="" width={24} height={24} className="block size-5 shrink-0" />
        </CornerDialogClose>
      </div>
      {body}
      {inbox.hasNextPage && (
        <div className="border-t border-[#e4e4e4] px-4 py-3 sm:px-6">
          <Button
            variant="light-outline"
            size="sm"
            className="w-full"
            disabled={inbox.isFetchingNextPage}
            onClick={() => void inbox.fetchNextPage()}
          >
            {inbox.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </CornerDialog>
  )
}
