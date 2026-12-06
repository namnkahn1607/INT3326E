import { useEffect, useState } from 'react'
import { ApiError } from '../../api/client'
import { getDriverAssignments, type DriverAssignment } from '../../api/endpoints/driver-assignments'
import { watchDriverResume } from './driver-resume'

const DRIVER_ASSIGNMENTS_CHANGED = 'parcelflow:driver-assignments-changed'

export function notifyDriverAssignmentsChanged(offerId?: string) {
  window.dispatchEvent(new CustomEvent(DRIVER_ASSIGNMENTS_CHANGED, { detail: { offerId } }))
}

export function useDriverAssignmentNotices(enabled: boolean, isOverview: boolean) {
  const [pending, setPending] = useState<DriverAssignment[] | null>(null)
  const [dismissed, setDismissed] = useState(() => new Set<string>())

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const { signal } = controller
    let reading = false
    let resync = false

    async function refresh(force = false) {
      if (reading) {
        if (force) resync = true
        return
      }
      reading = true
      resync = false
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
        if (resync && !signal.aborted) void refresh()
      }
    }

    function handleChanged(event: Event) {
      const offerId = (event as CustomEvent<{ offerId?: string }>).detail?.offerId
      if (offerId) setPending(current => current ? current.filter(item => item.offerId !== offerId) : null)
      void refresh(true)
    }

    const stopWatching = watchDriverResume(refresh)
    window.addEventListener(DRIVER_ASSIGNMENTS_CHANGED, handleChanged)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 3_000)
    void refresh()
    return () => {
      controller.abort()
      stopWatching()
      window.removeEventListener(DRIVER_ASSIGNMENTS_CHANGED, handleChanged)
      window.clearInterval(timer)
    }
  }, [enabled, isOverview])

  const pendingTotal = !enabled || pending === null ? null : new Set(pending.map(item => item.shipmentId)).size
  return {
    pendingCount: pendingTotal ?? 0,
    pendingStatCount: pendingTotal,
    notices: enabled && pending ? pending.filter(item => !dismissed.has(item.offerId)) : [],
    dismiss: (offerIds: string[]) => setDismissed(ids => new Set([...ids, ...offerIds])),
  }
}
