import { Link } from 'react-router'
import type { ShipmentResponse } from '../../types/shipment-api'
import { formatDateTime } from '../../utils'
import type { ActiveStatus, DriverTodayState } from './useDriverToday'

export function DriverToday({ groups, error }: DriverTodayState) {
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
