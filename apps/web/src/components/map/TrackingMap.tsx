import { useEffect, useRef, type ReactNode } from 'react'
import { divIcon, latLngBounds } from 'leaflet'
import { MapContainer, Marker, Popup, ZoomControl } from './google-map'
import { useMap } from './google-map-context'
import type { Coordinates } from '../../types/shipment-api'
import { useReducedMotion } from '../../features/auth/motion'
import activeVehicle from '../../assets/driver-markers/active.webp'
import stoppedVehicle from '../../assets/driver-markers/stopped.webp'
import offlineVehicle from '../../assets/driver-markers/offline.webp'
import 'leaflet/dist/leaflet.css'
import './tracking-map.css'

export interface TrackingPin {
  id: string; label: string; position: Coordinates; kind: 'pickup' | 'dropoff' | 'fresh' | 'stale'
  vehicleState?: 'active' | 'stopped' | 'offline'
}
function createPinIcons(active = false) {
  return Object.fromEntries(['pickup', 'dropoff', 'fresh', 'stale'].map(kind => [kind, divIcon({
    className: 'tracking-pin-shell', html: `<span class="tracking-pin tracking-pin--${kind}${active ? ' tracking-pin--active' : ''}"></span>`,
    iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14],
  })]))
}
const icons = createPinIcons()
const activeIcons = createPinIcons(true)
const vehicleImages = { active: activeVehicle, stopped: stoppedVehicle, offline: offlineVehicle }
const vehicleIcons = Object.fromEntries(Object.entries(vehicleImages).map(([state, src]) => [state, divIcon({
  className: 'tracking-pin-shell', html: `<span class="fleet-vehicle-pin fleet-vehicle-pin--${state}"><img src="${src}" alt="" aria-hidden="true" width="40" height="46" draggable="false" /></span>`,
  iconSize: [44, 48], iconAnchor: [22, 46], popupAnchor: [0, -44],
})]))

function Frame({ pins, scope, selectedId }: { pins: TrackingPin[]; scope: string; selectedId?: string }) {
  const map = useMap(), reduced = useReducedMotion(), previous = useRef({ key: '', driverId: '' })
  const fixed = pins.filter(pin => pin.kind === 'pickup' || pin.kind === 'dropoff')
  const driverId = fixed.length > 0 ? pins.find(pin => pin.kind === 'fresh' || pin.kind === 'stale')?.id : undefined
  const key = JSON.stringify([scope, selectedId, fixed.length > 0 ? fixed.map(pin => [pin.id, pin.position]) : pins.map(pin => pin.id)])
  useEffect(() => {
    if (pins.length === 0 || (key === previous.current.key && (!driverId || driverId === previous.current.driverId))) return
    // Losing GPS during a read must not undo the user's pan or zoom.
    previous.current = { key, driverId: driverId ?? '' }
    const selected = pins.find(pin => pin.id === selectedId)
    // Fleet selection can be followed immediately by a filter or route change.
    if (selected) map.setView([selected.position.lat, selected.position.lng], 14, { animate: !reduced && fixed.length > 0 })
    else map.fitBounds(latLngBounds(pins.map(pin => [pin.position.lat, pin.position.lng])), { padding: [36, 36], maxZoom: 15, animate: false })
  }, [key, driverId, pins, selectedId, map, reduced, fixed.length])
  return null
}

export function TrackingMap({ pins, scope, selectedId, activeId, onSelect, showPopups = true, children }: {
  pins: TrackingPin[]; scope: string; selectedId?: string; onSelect?: (id: string) => void
  activeId?: string; showPopups?: boolean; children?: ReactNode
}) {
  const first = pins[0]?.position
  return <MapContainer center={first ? [first.lat, first.lng] : [21.0285, 105.8342]} zoom={12}
    minZoom={1} maxZoom={20} zoomControl={false} scrollWheelZoom={false} className="tracking-leaflet-map">
    <ZoomControl position="bottomright" />
    <Frame pins={pins} scope={scope} selectedId={selectedId} />
    {pins.map(pin => <Marker key={pin.id} position={[pin.position.lat, pin.position.lng]}
      icon={pin.vehicleState ? vehicleIcons[pin.vehicleState] : (pin.id === activeId ? activeIcons : icons)[pin.kind]}
      zIndexOffset={pin.id === activeId ? 500 : 0}
      alt={pin.label} title={pin.label} eventHandlers={{ click: () => onSelect?.(pin.id) }}>
      {showPopups && <Popup>{pin.label}</Popup>}
    </Marker>)}
    {children}
  </MapContainer>
}

export default TrackingMap
