import { useEffect } from 'react'
import { latLngBounds } from 'leaflet'
import { CircleMarker, MapContainer, Polyline, Popup, ZoomControl } from '../../components/map/google-map'
import { useMap } from '../../components/map/google-map-context'
import type { Coordinates } from '../../types/shipment-api'
import type { ShipmentDirections } from '../../api/endpoints/directions'
import '../../components/map/tracking-map.css'

function RouteFrame({ route }: { route: ShipmentDirections }) {
  const map = useMap()
  useEffect(() => {
    map.fitBounds(latLngBounds(route.points.map(point => [point.lat, point.lng])), { padding: [32, 32], maxZoom: 17, animate: false })
    map.attributionControl.addAttribution('Tuyến đường © VIETMAP')
    return () => { map.attributionControl.removeAttribution('Tuyến đường © VIETMAP') }
  }, [map, route])
  return null
}
export default function DriverRouteMap({ route, origin, destination }: { route: ShipmentDirections; origin: Coordinates; destination: Coordinates }) {
  return <MapContainer center={origin} zoom={14} zoomControl={false} scrollWheelZoom={false} className="tracking-leaflet-map">
    <ZoomControl position="bottomright" />
    <DriverRouteLayer route={route} origin={origin} />
    <CircleMarker center={destination} radius={7} pathOptions={{ color: '#c2410c', fillOpacity: 1 }}><Popup>Điểm đến</Popup></CircleMarker>
  </MapContainer>
}

export function DriverRouteLayer({ route, origin }: { route: ShipmentDirections; origin: Coordinates }) {
  return <>
    <RouteFrame route={route} />
    <Polyline positions={route.points} pathOptions={{ color: '#ea580c', weight: 5 }} />
    <CircleMarker center={origin} radius={7} pathOptions={{ color: '#0369a1', fillOpacity: 1 }}><Popup>Vị trí xuất phát</Popup></CircleMarker>
  </>
}
