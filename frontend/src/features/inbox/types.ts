/** GET /me/notifications/inbox: in-app notifications for the header bell (newest first). */
export type InboxItem = {
  id: string
  type: string
  title: string
  message: string
  /** [label, value] pairs, e.g. ["Amount", "₦500,000"]. */
  lines: [string, string][]
  /** In-app path tapping it opens, e.g. "/transactions". */
  link: string | null
  created_at: string
  read: boolean
}

export type InboxPage = { items: InboxItem[]; next_cursor: string | null; unread_count: number }

export type UnreadCount = { unread_count: number }
