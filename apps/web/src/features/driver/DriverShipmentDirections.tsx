import { lazy, Suspense, useId } from 'react'
import type { Coordinates } from '../../types/shipment-api'
import { formatDriverDirections, useDriverDirections } from './useDriverDirections'

const RouteMap = lazy(() => import('./DriverRouteMap'))
export function DriverShipmentDirections({ shipmentId, stop, destination, getOrigin }: {
  shipmentId: string
  stop: 'pickup' | 'dropoff'
  destination: Coordinates
  getOrigin: () => Coordinates | null
}) {
  const panelId = useId()
  const point = stop === 'pickup' ? 'điểm lấy' : 'điểm giao'
  const { origin, locating, message, loading, route, error, toggleDirections, retryDirections } = useDriverDirections(shipmentId, stop, getOrigin)
  return <div className="driver-directions">
    <button className="btn btn-outline" type="button" aria-expanded={!!origin} aria-controls={panelId} disabled={locating} onClick={toggleDirections}>
      {origin ? `Ẩn đường đến ${point}` : stop === 'pickup' ? 'Chỉ đường đến điểm lấy' : 'Xem đường đến điểm giao'}
    </button>
    {locating && <p className="driver-note" role="status">Đang lấy vị trí để chỉ đường…</p>}
    {message && <p className="driver-note" role="status">{message}</p>}
    <div id={panelId} hidden={!origin}>
      {loading && <p className="driver-note" role="status">Đang tính tuyến đường…</p>}
      {error && <div role="status"><p className="driver-note">{error}</p>
        <button type="button" className="btn btn-outline" onClick={retryDirections}>Thử tính lại tuyến</button></div>}
      {origin && route && <>
        <p className="driver-note">{formatDriverDirections(route)}</p>
        <Suspense fallback={<p role="status">Đang tải bản đồ…</p>}><RouteMap route={route} origin={origin} destination={destination} /></Suspense>
      </>}
    </div>
  </div>
}
