import { useEffect, useState } from 'react'
import { ApiError } from '../../api/client'
import { getDriverAssignments, type DriverAssignment } from '../../api/endpoints/driver-assignments'
import { watchDriverResume } from './driver-resume'

export function useDriverAssignmentNotices(enabled: boolean, isOverview: boolean) {
  const [pending, setPending] = useState<DriverAssignment[]>([])
  const [dismissed, setDismissed] = useState(() => new Set<string>())

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const { signal } = controller
    let reading = false

    async function refresh() {
      if (reading) return
      reading = true
      try {
        const assignments = new Map<string, DriverAssignment>()
        let cursor: string | undefined
        do {
          const page = await getDriverAssignments('pending', cursor, undefined, signal)
          if (signal.aborted) return
          for (const item of page.data) assignments.set(item.offerId, item)
          if (page.nextCursor === cursor) break
          cursor = page.nextCursor ?? undefined
        } while (cursor)
        setPending([...assignments.values()])
        setDismissed(ids => new Set([...ids].filter(id => assignments.has(id))))
      } catch (cause) {
        if (!signal.aborted && cause instanceof ApiError &&
          (cause.status === 401 || cause.status === 403 || cause.code === 'USER_NOT_PROVISIONED')) {
          setPending([])
          setDismissed(new Set())
        }
      } finally {
        reading = false
      }
    }

    const stopWatching = watchDriverResume(refresh)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 3_000)
    void refresh()
    return () => { controller.abort(); stopWatching(); window.clearInterval(timer) }
  }, [enabled, isOverview])

  return {
    pendingCount: new Set(pending.map(item => item.shipmentId)).size,
    notices: pending.filter(item => !dismissed.has(item.offerId)),
    dismiss: (offerIds: string[]) => setDismissed(ids => new Set([...ids, ...offerIds])),
  }
}
