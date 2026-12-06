import { useEffect, type ComponentProps } from 'react'
import { MapContainer as LeafletMap, useMap } from 'react-leaflet'
import { OpenFreeMapBaseLayer } from './OpenFreeMapBaseLayer'
import 'leaflet/dist/leaflet.css'
import './google-map.css'

// Giữ đường dẫn import cũ để ba cổng dùng chung bản đồ mà không đổi bố cục.
export { Marker, Popup, Tooltip, ZoomControl, CircleMarker, Circle, Rectangle, Polyline } from 'react-leaflet'

function MapAccessibility() {
  const map = useMap()
  useEffect(() => {
    const element = map.getContainer()
    element.tabIndex = 0
    element.setAttribute('role', 'region')
    element.setAttribute('aria-label', 'Bản đồ')
    // Sidebar/dialog có thể đổi kích thước mà không phát window.resize.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (element.getClientRects().length) map.invalidateSize({ pan: false, debounceMoveend: true })
    })
    observer?.observe(element)
    return () => observer?.disconnect()
  }, [map])
  return null
}

export function MapContainer({ children, className = '', ...props }: ComponentProps<typeof LeafletMap>) {
  return <div className={'interactive-map-shell ' + className} data-map-gestures>
    <LeafletMap {...props} keyboard={false} className="interactive-map-canvas google-map-canvas">
      <MapAccessibility />
      <OpenFreeMapBaseLayer />
      {children}
    </LeafletMap>
  </div>
}
