import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { getShipmentDirections, type ShipmentDirections } from '../../api/endpoints/directions'
import type { Coordinates } from '../../types/shipment-api'

const RouteMap = lazy(() => import('./DriverRouteMap'))
export function DriverShipmentDirections({ shipmentId, stop, destination, getOrigin }: {
  shipmentId: string
  stop: 'pickup' | 'dropoff'
  destination: Coordinates
  getOrigin: () => Coordinates | null
}) {
  const [origin, setOrigin] = useState<Coordinates | null>(null)
  const [locating, setLocating] = useState(false)
  const [positionMessage, setPositionMessage] = useState('')
  const [result, setResult] = useState<{ origin: Coordinates; route?: ShipmentDirections; error?: string } | null>(null)
  const generation = useRef(0)
  const panelId = useId()
  const pickup = stop === 'pickup'
  const point = pickup ? 'điểm lấy' : 'điểm giao'
  useEffect(() => () => { generation.current++ }, [])
  useEffect(() => {
    if (!origin) return
    const request = new AbortController()
    // Tuyến chỉ tính khi bấm mở; các mẫu GPS tiếp theo không tự gọi API chỉ đường.
    getShipmentDirections(shipmentId, origin, request.signal).then(route => {
      if (!request.signal.aborted) setResult({ origin, route })
    }).catch(error => {
      if (!request.signal.aborted) setResult({ origin, error: error instanceof ApiError && error.status === 429
        ? 'Đang có nhiều yêu cầu chỉ đường. Hãy chờ một chút rồi thử lại.'
        : 'Chưa tải được tuyến đường. Hãy thử lại sau.' })
    })
    return () => request.abort()
  }, [shipmentId, origin])

  function toggleDirections() {
    setPositionMessage('')
    if (origin) { setOrigin(null); setResult(null); return }
    const currentOrigin = getOrigin()
    if (currentOrigin) { setOrigin(currentOrigin); return }
    if (!pickup) { setPositionMessage('Chưa có vị trí mới. Hãy kiểm tra mục Trạng thái GPS rồi thử lại.'); return }
    if (!navigator.geolocation) { setPositionMessage('Trình duyệt chưa hỗ trợ định vị trên trang này.'); return }
    const currentGeneration = ++generation.current
    const fail = (error?: GeolocationPositionError) => {
      if (currentGeneration !== generation.current) return
      setLocating(false)
      setPositionMessage(error?.code === 1
        ? 'Hãy cho phép ParcelFlow dùng vị trí trong cài đặt trình duyệt rồi thử lại.'
        : 'Chưa lấy được vị trí để chỉ đường. Hãy thử lại.')
    }
    setLocating(true)
    // Lấy vị trí một lần không bật chia sẻ GPS hoặc đổi trạng thái đơn.
    try {
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        if (currentGeneration !== generation.current) return
        setOrigin({ lat: coords.latitude, lng: coords.longitude }); setLocating(false)
      }, fail, { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 })
    } catch { fail() }
  }
  const current = result?.origin === origin ? result : null
  return <div className="driver-directions">
    <button className="btn btn-outline" type="button" aria-expanded={!!origin} aria-controls={panelId} disabled={locating} onClick={toggleDirections}>
      {origin ? `Ẩn đường đến ${point}` : pickup ? 'Chỉ đường đến điểm lấy' : 'Xem đường đến điểm giao'}
    </button>
    {locating && <p className="driver-note" role="status">Đang lấy vị trí để chỉ đường…</p>}
    {positionMessage && <p className="driver-note" role="status">{positionMessage}</p>}
    <div id={panelId} hidden={!origin}>
      {origin && !current && <p className="driver-note" role="status">Đang tính tuyến đường…</p>}
      {current?.error && <div role="status"><p className="driver-note">{current.error}</p>
        <button type="button" className="btn btn-outline" onClick={() => { setResult(null); setOrigin({ ...origin! }) }}>Thử tính lại tuyến</button></div>}
      {origin && current?.route && <>
        <p className="driver-note">{(current.route.distanceMeters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km · khoảng {Math.max(1, Math.ceil(current.route.durationSeconds / 60))} phút bằng xe máy</p>
        <Suspense fallback={<p role="status">Đang tải bản đồ…</p>}><RouteMap route={current.route} origin={origin} destination={destination} /></Suspense>
      </>}
    </div>
  </div>
}
