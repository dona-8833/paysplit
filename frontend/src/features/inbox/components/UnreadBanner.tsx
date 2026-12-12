import { Bell, X } from "lucide-react"
import { Link } from "react-router"

import { useInbox, useMarkRead, useNotificationsPanel } from "../hooks"

/** App-wide strip with the newest unread notification; dismissing it marks it read. */
export function UnreadBanner() {
  const { items, unread } = useInbox()
  const markRead = useMarkRead()
  const { setOpen } = useNotificationsPanel()
  const newest = items.find((item) => !item.read)
  if (!newest || unread === 0) return null
  const others = unread - 1

  return (
    <div role="status" className="w-full border-b border-[#cfe3ff] bg-[#f0f7ff] px-4 py-2.5 font-inter md:px-9">
      <div className="mx-auto flex max-w-[1440px] items-start gap-3 text-sm leading-5 text-[#171918]">
        <Bell aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-blue-500" />
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            <span className="font-semibold">{newest.title}:</span> {newest.message}
          </span>
          {newest.link && (
            <Link
              to={newest.link}
              onClick={() => markRead.mutate(newest.id)}
              className="font-medium text-blue-500 underline"
            >
              View
            </Link>
          )}
          {others > 0 && (
            <button type="button" onClick={() => setOpen(true)} className="font-medium text-blue-500 underline">
              {others === 1 ? "1 more unread" : `${others} more unread`}
            </button>
          )}
        </p>
        <button
          type="button"
          aria-label={`Dismiss: ${newest.title}`}
          onClick={() => markRead.mutate(newest.id)}
          className="-m-1 flex shrink-0 rounded-[6px] p-1 text-[#555653] hover:bg-[#dcebff]"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  )
}
