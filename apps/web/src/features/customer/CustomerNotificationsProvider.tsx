import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { getUnreadCount, saveReadReceipts } from '../../api/endpoints/notification-receipts'
import { usePolledResource } from '../../hooks/usePolledResource'
import { CustomerNotificationsContext } from './customer-notifications'

export function CustomerNotificationsProvider({ userId, children }: { userId?: string; children: ReactNode }) {
  const load = useCallback((signal: AbortSignal) => getUnreadCount(signal), [])
  const state = usePolledResource(load, userId, 10_000, undefined, true)
  const refresh = state.refresh
  const [readError, setReadError] = useState<string | null>(null)
  const confirmed = useRef(new Set<string>()), pending = useRef(new Set<string>())
  const writing = useRef(false), live = useRef(false), request = useRef<AbortController | null>(null)
  useEffect(() => {
    live.current = true
    return () => { live.current = false; request.current?.abort() }
  }, [])
  const markRead = useCallback((ids: string[]) => {
    if (!userId) return
    for (const id of ids) if (!confirmed.current.has(id)) pending.current.add(id)
    if (writing.current || !pending.current.size) return
    writing.current = true
    async function flush() {
      while (live.current && pending.current.size) {
        const batch = [...pending.current].slice(0, 100)
        batch.forEach(id => pending.current.delete(id))
        const controller = new AbortController(); request.current = controller
        try {
          await saveReadReceipts(batch, controller.signal)
          if (controller.signal.aborted || !live.current) break
          batch.forEach(id => confirmed.current.add(id))
          setReadError(null); refresh()
        } catch {
          if (!controller.signal.aborted && live.current) setReadError('Chưa lưu được trạng thái đã đọc.')
        }
      }
      writing.current = false
    }
    void flush()
  }, [userId, refresh])
  return <CustomerNotificationsContext.Provider value={{ unreadCount: state.data, markRead, readError }}>{children}</CustomerNotificationsContext.Provider>
}
