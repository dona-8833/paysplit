import { createContext, useContext } from "react"
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query"

import { useAccessToken } from "@/features/auth/hooks"

import { getInbox, markAllRead, markRead } from "./api"
import type { InboxPage } from "./types"

export const inboxKey = ["me", "inbox"] as const
/** New notifications show up within this long while the app is open (and on returning to the tab). */
const POLL_MS = 30_000

/** The in-app notifications, newest first; `unread` is the server's count across every page. */
export function useInbox() {
  const token = useAccessToken()
  const query = useInfiniteQuery({
    queryKey: inboxKey,
    queryFn: ({ pageParam }) => getInbox(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    enabled: Boolean(token),
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
  })
  const pages = query.data?.pages ?? []
  return {
    ...query,
    items: pages.flatMap((page) => page.items),
    unread: pages[0]?.unread_count ?? 0,
  }
}

type Inbox = InfiniteData<InboxPage, string | null>

/** Marks one notification (or all of them) read, updating the bell and banner at once. */
export function useMarkRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string | "all") => (id === "all" ? markAllRead() : markRead(id)),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: inboxKey })
      queryClient.setQueryData<Inbox>(inboxKey, (current) => {
        if (!current) return current
        const wasUnread = current.pages.some((page) => page.items.some((item) => item.id === id && !item.read))
        return {
          ...current,
          pages: current.pages.map((page, index) => ({
            ...page,
            unread_count: id === "all" ? 0 : index === 0 && wasUnread ? Math.max(0, page.unread_count - 1) : page.unread_count,
            items: page.items.map((item) => (id === "all" || item.id === id ? { ...item, read: true } : item)),
          })),
        }
      })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: inboxKey }),
  })
}

/** Opens the bell's panel from elsewhere in the shell (the unread banner's "View all"). */
export const NotificationsPanelContext = createContext<{ open: boolean; setOpen: (open: boolean) => void }>({
  open: false,
  setOpen: () => {},
})

export function useNotificationsPanel() {
  return useContext(NotificationsPanelContext)
}
