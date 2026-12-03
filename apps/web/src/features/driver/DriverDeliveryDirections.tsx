import { useState } from 'react'
import type { Coordinates } from '../../types/shipment-api'

export function DriverDeliveryDirections({ destination, getOrigin }: {
  destination: Coordinates
  getOrigin: () => Coordinates | null
}) {
  const [origin, setOrigin] = useState<Coordinates | null>(null)
  const [needsPosition, setNeedsPosition] = useState(false)
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_EMBED_API_KEY?.trim()
  if (!apiKey) return null

  function toggleDirections() {
    const nextOrigin = origin ? null : getOrigin()
    setOrigin(nextOrigin)
    setNeedsPosition(!origin && !nextOrigin)
  }

  const params = origin && new URLSearchParams({
    key: apiKey,
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    language: 'vi',
  })

  return <div className="driver-directions">
    <button className="btn btn-outline" type="button" aria-expanded={!!origin} aria-controls="driver-directions-map"
      onClick={toggleDirections}>{origin ? 'Ẩn đường đến điểm giao' : 'Xem đường đến điểm giao'}</button>
    {needsPosition && <p className="driver-note" role="status">Chưa có vị trí mới. Hãy kiểm tra mục Chia sẻ vị trí rồi thử lại.</p>}
    <div id="driver-directions-map" hidden={!params}>
      {params && <iframe title="Google Maps chỉ đường đến điểm giao"
        src={`https://www.google.com/maps/embed/v1/directions?${params}`}
        referrerPolicy="strict-origin-when-cross-origin" />}
    </div>
  </div>
}
