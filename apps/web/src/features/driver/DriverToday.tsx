import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { getShipments } from '../../api/endpoints/shipments'
import type { ShipmentResponse } from '../../types/shipment-api'
import { formatDateTime } from '../../utils'
import { driverShipmentError } from './driver-shipment-error'

type ActiveStatus = 'PICKED_UP' | 'ASSIGNED'

function deadline(shipment: ShipmentResponse) {
  return shipment.expectedDeliveryAt === null ? Number.MAX_SAFE_INTEGER : Date.parse(shipment.expectedDeliveryAt)
}

async function readActiveShipments(status: ActiveStatus, signal: AbortSignal) {
  const shipments = new Map<string, ShipmentResponse>()
  let cursor: string | undefined
  do {
    const page = await getShipments({ status, limit: 100, cursor, driverView: 'active' }, signal)
    signal.throwIfAborted()
    for (const shipment of page.data) {
      if (shipment.status === status) shipments.set(shipment.id, shipment)
    }
    cursor = page.pagination.nextCursor ?? undefined
  } while (cursor)
  return [...shipments.values()].sort((a, b) => deadline(a) - deadline(b))
}

export function DriverToday() {
  const [groups, setGroups] = useState<{ delivering: ShipmentResponse[]; awaitingPickup: ShipmentResponse[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    Promise.all([readActiveShipments('PICKED_UP', signal), readActiveShipments('ASSIGNED', signal)])
      .then(([delivering, assigned]) => {
        if (signal.aborted) return
        // A pickup between the two reads can put the same shipment in both responses.
        const deliveringIds = new Set(delivering.map(shipment => shipment.id))
        setGroups({ delivering, awaitingPickup: assigned.filter(shipment => !deliveringIds.has(shipment.id)) })
      }).catch(cause => {
        if (signal.aborted) return
        setError(driverShipmentError(cause))
        controller.abort()
      })
    return () => controller.abort()
  }, [])

  return <section className="driver-today" aria-labelledby="driver-today-title">
    <h3 id="driver-today-title">Việc hôm nay</h3>
    {error ? <p role="alert">Chưa tải được việc hôm nay. {error}</p>
      : !groups ? <p className="driver-today-meta" role="status">Đang tải việc hôm nay…</p>
        : <>
          <TodayGroup status="PICKED_UP" shipments={groups.delivering} />
          <TodayGroup status="ASSIGNED" shipments={groups.awaitingPickup} />
        </>}
  </section>
}

function TodayGroup({ status, shipments }: { status: ActiveStatus; shipments: ShipmentResponse[] }) {
  const delivering = status === 'PICKED_UP'
  return <section aria-labelledby={'driver-today-' + status}>
    <h4 id={'driver-today-' + status}>{delivering ? 'Đang giao' : 'Chờ lấy hàng'}</h4>
    {shipments.length === 0
      ? <p className="driver-today-meta">{delivering ? 'Không có đơn đang giao.' : 'Không có đơn chờ lấy hàng.'}</p>
      : <ul className="driver-today-list">{shipments.map(shipment => <li key={shipment.id}>
        <div className="driver-today-stop">
          <strong translate="no">{shipment.trackingNumber}</strong>
          {shipment.isLate && <span className="driver-today-late">Quá hạn</span>}
          <p>{delivering ? shipment.dropoffAddress : shipment.pickupAddress}</p>
          <p className="driver-today-meta">{shipment.expectedDeliveryAt
            ? <>Hạn giao <time dateTime={shipment.expectedDeliveryAt}>{formatDateTime(shipment.expectedDeliveryAt)}</time></>
            : 'Chưa có hạn giao'}</p>
        </div>
        <Link className={'btn ' + (delivering ? 'btn-primary' : 'btn-outline')}
          to={'/driver/shipments/' + shipment.id}>
          {delivering ? 'Tiếp tục giao' : 'Xem đơn lấy hàng'}<span className="sr-only"> {shipment.trackingNumber}</span>
        </Link>
      </li>)}</ul>}
  </section>
}
