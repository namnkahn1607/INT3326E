import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { getShipmentDirections, type ShipmentDirections } from '../../api/endpoints/directions'
import type { Coordinates } from '../../types/shipment-api'

type DirectionStop = 'pickup' | 'dropoff'
type Request = { scope: string; origin?: Coordinates; locating?: boolean; message?: string }

export function formatDriverDirections(route: ShipmentDirections) {
  const distance = (route.distanceMeters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })
  return `${distance} km · khoảng ${Math.max(1, Math.ceil(route.durationSeconds / 60))} phút bằng xe máy`
}

export function useDriverDirections(shipmentId: string | undefined, stop: DirectionStop, getOrigin: () => Coordinates | null) {
  const scope = `${shipmentId ?? ''}:${stop}`
  const [request, setRequest] = useState<Request>({ scope })
  const [result, setResult] = useState<{ origin: Coordinates; route?: ShipmentDirections; error?: string } | null>(null)
  const generation = useRef(0)
  if (request.scope !== scope) setRequest({ scope })
  const { origin, locating, message } = request

  useEffect(() => () => { generation.current++ }, [scope])
  useEffect(() => {
    if (!shipmentId || !origin) return
    const controller = new AbortController()
    // Chỉ tính tuyến theo thao tác của tài xế, vì GPS cập nhật liên tục.
    getShipmentDirections(shipmentId, origin, controller.signal).then(route => {
      if (!controller.signal.aborted) setResult({ origin, route })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ origin, error: error instanceof ApiError && error.status === 429
        ? 'Đang có nhiều yêu cầu chỉ đường. Hãy chờ một chút rồi thử lại.'
        : 'Chưa tải được tuyến đường. Hãy thử lại sau.' })
    })
    return () => controller.abort()
  }, [shipmentId, origin])

  function toggleDirections() {
    if (origin) { setRequest({ scope }); setResult(null); return }
    const currentOrigin = getOrigin()
    if (currentOrigin) { setRequest({ scope, origin: currentOrigin }); return }
    if (stop === 'dropoff') {
      setRequest({ scope, message: 'Chưa có vị trí mới. Hãy kiểm tra mục Trạng thái GPS rồi thử lại.' })
      return
    }
    if (!navigator.geolocation) {
      setRequest({ scope, message: 'Trình duyệt chưa hỗ trợ định vị trên trang này.' })
      return
    }
    const currentGeneration = ++generation.current
    const fail = (error?: GeolocationPositionError) => {
      if (currentGeneration !== generation.current) return
      setRequest({ scope, message: error?.code === 1
        ? 'Hãy cho phép ParcelFlow dùng vị trí trong cài đặt trình duyệt rồi thử lại.'
        : 'Chưa lấy được vị trí để chỉ đường. Hãy thử lại.' })
    }
    setRequest({ scope, locating: true })
    // Lấy vị trí một lần không bật chia sẻ GPS hoặc đổi trạng thái đơn.
    try {
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        if (currentGeneration === generation.current) setRequest({ scope, origin: { lat: coords.latitude, lng: coords.longitude } })
      }, fail, { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 })
    } catch { fail() }
  }

  const current = origin && result?.origin === origin ? result : null
  return { origin, locating, message, route: current?.route, error: current?.error, loading: !!origin && !current,
    toggleDirections, retryDirections: () => { if (origin) setRequest({ scope, origin: { ...origin } }) } }
}
