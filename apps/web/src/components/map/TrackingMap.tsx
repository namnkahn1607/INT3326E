import { useEffect, useRef } from 'react'
import { divIcon, latLngBounds } from 'leaflet'
import { MapContainer, Marker, Polyline, Popup, ZoomControl, useMap } from 'react-leaflet'
import type { Coordinates } from '../../types/shipment-api'
import { useReducedMotion } from '../../features/auth/motion'
import { OsmBaseLayer } from './OsmBaseLayer'
import 'leaflet/dist/leaflet.css'
import './tracking-map.css'

export interface TrackingPin {
  id: string; label: string; position: Coordinates; kind: 'pickup' | 'dropoff' | 'fresh' | 'stale'
}
const icons = Object.fromEntries(['pickup', 'dropoff', 'fresh', 'stale'].map(kind => [kind, divIcon({
  className: 'tracking-pin-shell', html: `<span class="tracking-pin tracking-pin--${kind}"></span>`,
  iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14],
})]))

type RouteLine = [number, number][]
const routeStyle = { color: '#245bdb', weight: 5, opacity: 0.9 }

function Frame({ pins, scope, selectedId, route }: { pins: TrackingPin[]; scope: string; selectedId?: string; route?: RouteLine }) {
  const map = useMap(), reduced = useReducedMotion()
  const previous = useRef<{ key: string; driverId: string; route?: RouteLine }>({ key: '', driverId: '' })
  const fixed = pins.filter(pin => pin.kind === 'pickup' || pin.kind === 'dropoff')
  const driverId = fixed.length > 0 ? pins.find(pin => pin.kind === 'fresh' || pin.kind === 'stale')?.id : undefined
  const key = JSON.stringify([scope, selectedId, fixed.length > 0 ? fixed.map(pin => [pin.id, pin.position]) : pins.map(pin => pin.id)])
  useEffect(() => {
    if (pins.length === 0 || (key === previous.current.key && route === previous.current.route &&
      (!driverId || driverId === previous.current.driverId))) return
    // Losing GPS during a read must not undo the user's pan or zoom.
    previous.current = { key, driverId: driverId ?? '', route }
    const selected = pins.find(pin => pin.id === selectedId)
    if (selected) map.setView([selected.position.lat, selected.position.lng], 14, { animate: !reduced })
    else {
      const bounds = latLngBounds(pins.map(pin => [pin.position.lat, pin.position.lng]))
      if (route?.length) bounds.extend(latLngBounds(route))
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate: false })
    }
  }, [key, driverId, pins, selectedId, route, map, reduced])
  return null
}

export function TrackingMap({ pins, scope, selectedId, onSelect, route }: {
  pins: TrackingPin[]; scope: string; selectedId?: string; onSelect?: (id: string) => void; route?: RouteLine
}) {
  const first = pins[0]?.position
  return <MapContainer center={first ? [first.lat, first.lng] : [21.0285, 105.8342]} zoom={12}
    minZoom={1} maxZoom={20} zoomControl={false} scrollWheelZoom={false} className="tracking-leaflet-map">
    <OsmBaseLayer /><ZoomControl position="bottomright" />
    <Frame pins={pins} scope={scope} selectedId={selectedId} route={route} />
    {route && <Polyline positions={route} pathOptions={routeStyle} interactive={false} />}
    {pins.map(pin => <Marker key={pin.id} position={[pin.position.lat, pin.position.lng]} icon={icons[pin.kind]}
      alt={pin.label} title={pin.label} eventHandlers={{ click: () => onSelect?.(pin.id) }}>
      <Popup>{pin.label}</Popup>
    </Marker>)}
  </MapContainer>
}

export default TrackingMap
