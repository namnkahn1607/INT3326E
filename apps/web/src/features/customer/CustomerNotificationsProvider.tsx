import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { usePolledResource } from '../../hooks/usePolledResource'
import { CustomerNotificationsContext, loadUnreadNotificationIds, readNotificationIds } from './customer-notifications'

export function CustomerNotificationsProvider({ userId, children }: { userId?: string; children: ReactNode }) {
  const storageKey = 'parcelflow:customer:' + userId + ':read-notifications'
  const [read, setRead] = useState(() => readNotificationIds(storageKey))
  const load = useCallback((signal: AbortSignal) => loadUnreadNotificationIds(read, signal), [read])
  const state = usePolledResource(load, userId, 10_000)
  const markRead = useCallback((ids: string[]) => {
    setRead(previous => {
      if (ids.every(id => previous.has(id))) return previous
      return new Set([...previous, ...ids])
    })
  }, [])
  useEffect(() => {
    if (!userId) return
    try { localStorage.setItem(storageKey, JSON.stringify([...read])) }
    catch { /* Read receipts still work for this visit when browser storage is blocked. */ }
  }, [read, storageKey, userId])
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setRead(readNotificationIds(storageKey))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [storageKey])
  const unreadCount = state.data ? state.data.filter(id => !read.has(id)).length : null
  return <CustomerNotificationsContext.Provider value={{ unreadCount, markRead }}>{children}</CustomerNotificationsContext.Provider>
}
