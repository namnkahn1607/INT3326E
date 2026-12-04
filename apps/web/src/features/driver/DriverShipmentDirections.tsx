import { useState } from 'react'
import type { Coordinates } from '../../types/shipment-api'

export function DriverShipmentDirections({ stop, destination, getOrigin }: {
  stop: 'pickup' | 'dropoff'
  destination: Coordinates
  getOrigin: () => Coordinates | null
}) {
  const [origin, setOrigin] = useState<Coordinates | null>(null)
  const [locating, setLocating] = useState(false)
  const [positionMessage, setPositionMessage] = useState('')
  const pickup = stop === 'pickup'
  const point = pickup ? 'điểm lấy' : 'điểm giao'
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_EMBED_API_KEY?.trim()
  if (!apiKey) return pickup
    ? <p className="driver-note">Chỉ đường đến điểm lấy hiện chưa khả dụng.</p>
    : null

  function toggleDirections() {
    setPositionMessage('')
    if (origin) {
      setOrigin(null)
      return
    }
    const currentOrigin = getOrigin()
    if (currentOrigin) {
      setOrigin(currentOrigin)
      return
    }
    if (!pickup) {
      setPositionMessage('Chưa có vị trí mới. Hãy kiểm tra mục Trạng thái GPS rồi thử lại.')
      return
    }
    if (!navigator.geolocation) {
      setPositionMessage('Trình duyệt chưa hỗ trợ định vị trên trang này.')
      return
    }

    const fail = (error?: GeolocationPositionError) => {
      setLocating(false)
      setPositionMessage(error?.code === 1
        ? 'Hãy cho phép ParcelFlow dùng vị trí trong cài đặt trình duyệt rồi thử lại.'
        : 'Chưa lấy được vị trí để chỉ đường. Hãy thử lại.')
    }
    setLocating(true)
    // A one-time fix for directions does not start sharing GPS with ParcelFlow.
    try {
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        setOrigin({ lat: coords.latitude, lng: coords.longitude })
        setLocating(false)
      }, fail, { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 })
    } catch {
      fail()
    }
  }

  const params = origin && new URLSearchParams({
    key: apiKey,
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    language: 'vi',
  })

  return <div className="driver-directions">
    <button className="btn btn-outline" type="button" aria-expanded={!!origin} aria-controls="driver-directions-map"
      disabled={locating} onClick={toggleDirections}>
      {origin ? `Ẩn đường đến ${point}` : pickup ? 'Chỉ đường đến điểm lấy' : 'Xem đường đến điểm giao'}
    </button>
    {locating && <p className="driver-note" role="status">Đang lấy vị trí để chỉ đường…</p>}
    {positionMessage && <p className="driver-note" role="status">{positionMessage}</p>}
    <div id="driver-directions-map" hidden={!params}>
      {params && <iframe title={`Google Maps chỉ đường đến ${point}`}
        src={`https://www.google.com/maps/embed/v1/directions?${params}`}
        referrerPolicy="strict-origin-when-cross-origin" />}
    </div>
  </div>
}
