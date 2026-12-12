import { api } from "@/lib/api-client"

import type { InboxPage, UnreadCount } from "./types"

export const INBOX_PAGE_SIZE = 20

export function getInbox(cursor: string | null) {
  const params = new URLSearchParams({ limit: String(INBOX_PAGE_SIZE) })
  if (cursor) params.set("cursor", cursor)
  return api.get<InboxPage>(`/me/notifications/inbox?${params}`)
}

export function markRead(id: string) {
  return api.post<UnreadCount>(`/me/notifications/${encodeURIComponent(id)}/read`)
}

export function markAllRead() {
  return api.post<UnreadCount>("/me/notifications/read-all")
}
