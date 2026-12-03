import { lazy, Suspense, useEffect } from 'react'
import { ApiError } from '../../api/client'
import { usePollingTracking } from '../../hooks/usePollingTracking'
import { useAuth } from '../../features/auth/useAuth'
import { StatusBadge } from '../ui/StatusBadge'
import { ShipmentEta } from './ShipmentEta'
import { formatDateTime } from '../../utils'
import type { TrackingPin } from '../map/TrackingMap'
import type { ShipmentTrackingProps } from './ShipmentTracking'
import { gpsFreshness } from './gps-freshness'
import { useGpsClock } from './useGpsClock'
import '../map/tracking-map.css'

const TrackingMap = lazy(() => import('../map/TrackingMap'))
function trackingReadError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Phiên đăng nhập đã hết hạn.'
    if (error.status === 403) return 'Bạn không có quyền xem vị trí của đơn này.'
    if (error.status === 404) return 'Không tìm thấy đơn hoặc chưa thể theo dõi đơn này.'
    if (error.code === 'INVALID_RESPONSE') return 'Chưa tải được vị trí. Vui lòng thử lại sau.'
  }
  return 'Chưa tải được vị trí. Vui lòng kiểm tra kết nối và thử lại.'
}

export default function ShipmentTrackingPanel({ id, pickupLocation, dropoffLocation, onStateChange }: Omit<ShipmentTrackingProps, 'status'>) {
  const { user } = useAuth(), now = useGpsClock()
  const tracking = usePollingTracking(id, undefined, 5000, user?.id)
  const data = tracking.data
  const status = data?.status, driverId = data?.driverId, isLate = data?.isLate
  useEffect(() => {
    if (status) onStateChange?.(status, driverId ?? null, isLate ?? null)
  }, [status, driverId, isLate, onStateChange])
  const terminal = data?.status === 'DELIVERED' || data?.status === 'DELIVERY_FAILED'
  const freshness = gpsFreshness(data?.currentDriverLocation ?? null, data?.locationClientTimestamp ?? null,
    data?.isLocationStale ?? null, Math.max(now, tracking.updatedAt ?? 0))
  const error = tracking.error
  const blocked = error instanceof ApiError && ([401, 403, 404].includes(error.status) ||
    ['INVALID_RESPONSE', 'INVALID_SHIPMENT_ID', 'USER_NOT_PROVISIONED'].includes(error.code))
  const pickup = data?.pickupLocation ?? pickupLocation
  const dropoff = data?.dropoffLocation ?? dropoffLocation
  const pins: TrackingPin[] = !blocked && pickup && dropoff ? [
    { id: 'pickup', label: 'Điểm lấy hàng', kind: 'pickup', position: pickup },
    { id: 'dropoff', label: 'Điểm giao hàng', kind: 'dropoff', position: dropoff },
    ...(data?.currentDriverLocation && !terminal ? [{ id: data.driverId!, label: freshness === 'fresh' ? 'Vị trí tài xế' : 'Vị trí tài xế ghi nhận gần nhất',
      kind: freshness === 'fresh' ? 'fresh' as const : 'stale' as const, position: data.currentDriverLocation }] : []),
  ] : []
  return <section className="shipment-tracking" aria-label="Theo dõi vị trí đơn hàng" aria-busy={tracking.loading || tracking.refreshing}>
    <div className="tracking-toolbar"><h2>Theo dõi giao hàng</h2>
      <button type="button" className="btn btn-outline" disabled={tracking.loading || tracking.refreshing} onClick={tracking.refresh}>
        {tracking.loading ? 'Đang tải…' : tracking.refreshing ? 'Đang cập nhật…' : 'Tải lại vị trí'}
      </button>
    </div>
    <div className="tracking-feedback">
      {tracking.loading && <p className="tracking-message" role="status">Đang tải vị trí…</p>}
      {!!error && <p className="tracking-message" role="alert">{trackingReadError(error)}</p>}
      {data && <div className="tracking-meta">
        <StatusBadge status={data.status} />
        <span role="status">
        <span className="tracking-gps-state" data-gps={terminal ? 'hidden' : freshness}>{terminal ? 'Đã kết thúc · Ẩn vị trí tài xế'
          : data.status === 'CREATED' ? 'Chưa phân công tài xế' : freshness === 'missing' ? 'Chưa có vị trí tài xế'
            : freshness === 'stale' ? 'Vị trí chưa được cập nhật gần đây' : 'Vị trí vừa được cập nhật'}</span>
        </span>
        {data.locationClientTimestamp && <span>Vị trí ghi nhận lúc <time dateTime={data.locationClientTimestamp}>{formatDateTime(data.locationClientTimestamp)}</time></span>}
      </div>}
    </div>
    {data && <ShipmentEta data={data} freshness={freshness} />}
    {pins.length > 0 && <>
      <Suspense fallback={<p role="status">Đang mở bản đồ…</p>}>
        <TrackingMap pins={pins} scope={JSON.stringify([user?.id, id])} />
      </Suspense>
      <dl className="tracking-points">{pins.map(pin => <div key={pin.id}><dt>{pin.label}</dt><dd>{pin.position.lat}, {pin.position.lng}</dd></div>)}</dl>
    </>}
  </section>
}
