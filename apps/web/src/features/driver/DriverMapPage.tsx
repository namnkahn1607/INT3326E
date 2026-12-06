import { Link, useOutletContext, useSearchParams } from 'react-router'
import { TrackingMap, type TrackingPin } from '../../components/map/TrackingMap'
import { Icon } from '../../components/ui/Icon'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { usePolledResource } from '../../hooks/usePolledResource'
import type { ShipmentResponse } from '../../types/shipment-api'
import { formatDateTime } from '../../utils'
import type { DriverGpsOutlet } from './DriverGpsSession'
import { DriverRouteLayer } from './DriverRouteMap'
import { readActiveShipments } from './driver-active-shipments'
import { driverShipmentError, splitAddressLine } from './driver-shipment-error'
import { formatDriverDirections, useDriverDirections } from './useDriverDirections'
import './driver-map.css'

const stopLabels = { pickup: 'Điểm lấy', dropoff: 'Điểm giao' } as const
const readMapShipments = (signal: AbortSignal) => readActiveShipments({ driverView: 'active' }, signal)

function shipmentStop(shipment: ShipmentResponse) {
  return shipment.status === 'PICKED_UP'
    ? { kind: 'dropoff' as const, position: shipment.dropoffLocation, address: shipment.dropoffAddress }
    : { kind: 'pickup' as const, position: shipment.pickupLocation, address: shipment.pickupAddress }
}

export default function DriverMapPage({ accountId }: { accountId: string }) {
  const { data, error, loading, refreshing, refresh } = usePolledResource(readMapShipments, accountId, 30_000, undefined, true)
  return <div className="driver-dashboard driver-map-page">
    <header className="driver-map-heading">
      <h1 className="driver-page-heading">Bản đồ</h1>
      <button type="button" className="btn btn-outline driver-refresh-btn" onClick={refresh}
        disabled={loading || refreshing} aria-label="Làm mới điểm dừng" title="Làm mới điểm dừng"><Icon name="refresh" /></button>
    </header>
    {loading && <div className="driver-map-feedback" role="status">Đang tải điểm dừng…</div>}
    {error != null && <div className="driver-map-feedback" role="alert">
      <p>{driverShipmentError(error)}</p>
      <button type="button" className="btn btn-outline" onClick={refresh}>Thử tải lại</button>
    </div>}
    {data && (data.length > 0 ? <DriverMapWorkspace shipments={data} scope={accountId} /> : <div className="driver-map-feedback">
      <span className="driver-map-empty-icon"><Icon name="map" /></span>
      <h2>Chưa có điểm dừng</h2>
      <p>Điểm lấy hoặc giao sẽ hiện khi bạn có đơn đang xử lý.</p>
      <Link className="btn btn-outline" to="/driver?view=pending">Xem đơn mới <Icon name="arrow" /></Link>
    </div>)}
  </div>
}

function DriverMapWorkspace({ shipments, scope }: { shipments: ShipmentResponse[]; scope: string }) {
  const [params, setParams] = useSearchParams()
  const { getDirectionsOrigin } = useOutletContext<DriverGpsOutlet | null>() ?? {}
  const focused = shipments.find(shipment => shipment.id === params.get('shipmentId'))
  const selected = focused ?? shipments[0]
  const stop = shipmentStop(selected)
  const { origin, locating, message, loading, route, error, toggleDirections, retryDirections } =
    useDriverDirections(selected.id, stop.kind, () => getDirectionsOrigin?.(stop.kind === 'dropoff' ? selected.id : undefined) ?? null)
  const { primary, secondary } = splitAddressLine(stop.address)
  const pins: TrackingPin[] = shipments.map(shipment => {
    const point = shipmentStop(shipment)
    return { id: shipment.id, kind: point.kind, position: point.position, label: stopLabels[point.kind] + ' · ' + shipment.trackingNumber }
  })

  function selectStop(id: string) {
    if (id === focused?.id) return
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('shipmentId', id)
      return next
    }, { replace: true, preventScrollReset: true })
  }

  return <div className="driver-map-workspace">
    <div className="driver-map-canvas">
      <TrackingMap pins={pins} scope={scope} selectedId={focused?.id} activeId={selected.id} onSelect={selectStop} showPopups={false}>
        {origin && route && <DriverRouteLayer route={route} origin={origin} />}
      </TrackingMap>
      <div className="driver-map-legend" aria-label="Chú giải bản đồ">
        <span><i data-kind="pickup" />{stopLabels.pickup}</span>
        <span><i data-kind="dropoff" />{stopLabels.dropoff}</span>
      </div>
    </div>

    <section className="driver-map-selected" aria-labelledby="driver-map-stop-title">
      <div className="driver-map-stop-heading" aria-live="polite">
        <div className="driver-map-stop-meta">
          <span data-kind={stop.kind}><Icon name="pin" />{stopLabels[stop.kind]}</span>
          <StatusBadge status={selected.status} />
        </div>
        <h2 id="driver-map-stop-title">{primary}</h2>
        {secondary && <p className="driver-map-address">{secondary}</p>}
        <p className="driver-map-order-meta">
          <span>{selected.trackingNumber}</span>
          {selected.expectedDeliveryAt && <time dateTime={selected.expectedDeliveryAt}>Hạn {formatDateTime(selected.expectedDeliveryAt)}</time>}
        </p>
      </div>
      <div className="driver-map-actions">
        <button className="btn btn-primary" type="button" aria-expanded={!!origin} aria-controls="driver-map-directions"
          disabled={locating} onClick={() => { selectStop(selected.id); toggleDirections() }}>
          <Icon name="send" />{origin ? 'Ẩn tuyến' : 'Chỉ đường'}
        </button>
        <Link className="btn btn-outline" to={'/driver/shipments/' + selected.id} state={{ fromMap: true }}>Xem chi tiết <Icon name="arrow" /></Link>
      </div>
      <div id="driver-map-directions" className="driver-map-route" hidden={!origin && !locating && !message}>
        {(locating || loading || message) && <p role="status">{message || (locating ? 'Đang lấy vị trí để chỉ đường…' : 'Đang tính tuyến đường…')}</p>}
        {error && <div role="status"><p>{error}</p><button type="button" className="btn btn-outline" onClick={retryDirections}>Thử tính lại tuyến</button></div>}
        {route && <p className="driver-map-route-estimate" role="status">{formatDriverDirections(route)}</p>}
      </div>
    </section>

    <section className="driver-map-stops" aria-labelledby="driver-map-stops-title">
      <h2 id="driver-map-stops-title">Điểm dừng <span>({shipments.length})</span></h2>
      <ul>
        {shipments.map(shipment => {
          const point = shipmentStop(shipment)
          return <li key={shipment.id}>
            <button type="button" aria-pressed={selected.id === shipment.id} onClick={() => selectStop(shipment.id)}>
              <span className="driver-map-stop-icon" data-kind={point.kind}><Icon name={point.kind === 'pickup' ? 'box' : 'truck'} /></span>
              <span className="driver-map-stop-copy">
                <strong>{shipment.trackingNumber}</strong>
                <span>{stopLabels[point.kind]} · {splitAddressLine(point.address).primary}</span>
              </span>
              <Icon name="chevron" />
            </button>
          </li>
        })}
      </ul>
    </section>
  </div>
}
