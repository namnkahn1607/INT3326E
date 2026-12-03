import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../api/client'
import { getShipments } from '../../api/endpoints/shipments'
import type { ShipmentResponse } from '../../types/shipment-api'
import companionAvatar from './companion/avatar.webp'
import { watchDriverResume } from './driver-resume'

type Assignment = Pick<ShipmentResponse, 'id' | 'trackingNumber' | 'updatedAt'>

export function DriverAssignmentNotice({ isOverview }: { isOverview: boolean }) {
  const lastAssignments = useRef<Map<string, Assignment> | null>(null)
  const [notices, setNotices] = useState<Assignment[]>([])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let reading = false

    async function refresh() {
      if (reading) return
      reading = true
      const assignments = new Map<string, Assignment>()
      let cursor: string | undefined
      try {
        do {
          const page = await getShipments({ status: 'ASSIGNED', limit: 100, cursor }, signal)
          if (signal.aborted) return
          for (const { id, trackingNumber, updatedAt, status } of page.data) {
            if (status === 'ASSIGNED') assignments.set(id, { id, trackingNumber, updatedAt })
          }
          cursor = page.pagination.nextCursor ?? undefined
        } while (cursor)

        const previous = lastAssignments.current
        lastAssignments.current = assignments
        if (previous) {
          // An ASSIGNED shipment's timestamp changes when dispatch assigns it again.
          setNotices(unread => {
            const pending = new Set(unread.map(item => item.id))
            return [...assignments.values()].filter(item => pending.has(item.id) || previous.get(item.id)?.updatedAt !== item.updatedAt)
          })
        }
      } catch (cause) {
        if (!signal.aborted && cause instanceof ApiError &&
          (cause.status === 401 || cause.status === 403 || cause.code === 'USER_NOT_PROVISIONED')) {
          lastAssignments.current = null
          setNotices([])
        }
      } finally {
        reading = false
      }
    }

    const stopWatching = watchDriverResume(refresh)
    void refresh()
    return () => { controller.abort(); stopWatching() }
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
      <ul aria-label="Đơn mới được phân công">{notices.map(({ id, trackingNumber }) => <li key={id}>
        <Link to={'/driver/shipments/' + id} translate="no" onClick={() => setNotices(items => items.filter(item => item.id !== id))}>
          {trackingNumber}
        </Link>
      </li>)}</ul>
      <button type="button" className="btn btn-outline" onClick={() => setNotices([])}>Đã xem thông báo</button>
    </>}
  </div>
}
