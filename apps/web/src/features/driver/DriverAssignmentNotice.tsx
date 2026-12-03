import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../api/client'
import companionAvatar from './companion/avatar.webp'
import { getDriverAssignments, type DriverAssignment } from '../../api/endpoints/driver-assignments'
import { watchDriverResume } from './driver-resume'

export function DriverAssignmentNotice({ isOverview }: { isOverview: boolean }) {
  const dismissed = useRef(new Set<string>())
  const [notices, setNotices] = useState<DriverAssignment[]>([])

  useEffect(() => {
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
        const pendingIds = new Set(assignments.keys())
        dismissed.current = new Set([...dismissed.current].filter(id => pendingIds.has(id)))
        setNotices([...assignments.values()].filter(item => !dismissed.current.has(item.offerId)))
      } catch (cause) {
        if (!signal.aborted && cause instanceof ApiError &&
          (cause.status === 401 || cause.status === 403 || cause.code === 'USER_NOT_PROVISIONED')) {
          dismissed.current.clear()
          setNotices([])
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
  }, [isOverview])

  return <div className={notices.length ? 'driver-assignment-notice' : undefined}>
    <div className="driver-assignment-heading">
      {notices.length > 0 && <img src={companionAvatar} width={48} height={48} alt="" />}
      <div>
        {notices.length > 0 && <p className="driver-companion-name">Thỏ Giao Hàng</p>}
        <p role="status">{notices.length > 0 ? `Bạn có ${notices.length} đơn mới được phân công.` : ''}</p>
      </div>
    </div>
    {notices.length > 0 && <>
      <ul aria-label="Đơn mới được phân công">{notices.map(({ offerId, trackingNumber }) => <li key={offerId}>
        <Link to={'/driver?view=pending&trackingNumber=' + trackingNumber} translate="no" onClick={() => {
          dismissed.current.add(offerId)
          setNotices(items => items.filter(item => item.offerId !== offerId))
        }}>
          {trackingNumber}
        </Link>
      </li>)}</ul>
      <button type="button" className="btn btn-outline" onClick={() => {
        for (const item of notices) dismissed.current.add(item.offerId)
        setNotices([])
      }}>Đã xem thông báo</button>
    </>}
  </div>
}
