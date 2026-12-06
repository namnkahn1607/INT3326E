import { createContext, useContext } from 'react'
import { getNotifications } from '../../api/endpoints/notifications'

export const CustomerNotificationsContext = createContext<{
  unreadCount: number | null
  markRead: (ids: string[]) => void
  readError: string | null
}>({ unreadCount: null, markRead: () => {}, readError: null })

export const useCustomerNotifications = () => useContext(CustomerNotificationsContext)

export function readNotificationIds(key: string): Set<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [])
  } catch { return new Set() }
}

export async function loadUnreadNotificationIds(read: Set<string>, signal: AbortSignal) {
  const unread = new Set<string>()
  const cursors = new Set<string>()
  let cursor: string | undefined
  do {
    const page = await getNotifications(cursor, signal)
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    for (const item of page.data) if (!read.has(item.id)) unread.add(item.id)
    // The badge shows 99+; avoid reading older pages once that is known.
    if (!page.pagination.hasMore || unread.size > 99) return [...unread]
    const next = page.pagination.nextCursor
    if (!next || cursors.has(next)) throw new Error('Invalid notification pagination')
    cursors.add(next); cursor = next
  } while (!signal.aborted)
  throw new DOMException('Aborted', 'AbortError')
}
