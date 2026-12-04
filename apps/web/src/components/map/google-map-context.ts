import { createContext, useContext, useEffect } from 'react'
import type { GoogleMapsSdk, GoogleMapInstance, GooglePoint } from './google-sdk'

export type PointInput = GooglePoint | [number, number]
export interface FrameOptions { padding?: [number, number]; maxZoom?: number; animate?: boolean }
export interface MapPoint extends GooglePoint { wrap(): GooglePoint }
export interface MapAdapter {
  raw: GoogleMapInstance; sdk: GoogleMapsSdk
  setView(center: PointInput, zoom: number, options?: { animate?: boolean }): void
  fitBounds(box: unknown, options?: FrameOptions): void
  getContainer(): HTMLDivElement; invalidateSize(options?: unknown): void
  getCenter(): MapPoint; panBy(offset: [number, number], options?: unknown): void
}
export const MapContext = createContext<MapAdapter | null>(null)
export function useMap(): MapAdapter {
  const map = useContext(MapContext)
  if (!map) throw new Error('Map context is unavailable')
  return map
}
export function useMapEvents(events: Record<string, (event: { latlng: MapPoint }) => void>) {
  const map = useMap()
  useEffect(() => {
    const listeners = Object.entries(events).map(([name, callback]) => map.raw.addListener(name === 'zoomstart' ? 'zoom_changed' : name, event => {
      const value = event?.latLng ? { lat: event.latLng.lat(), lng: event.latLng.lng() } : map.getCenter()
      callback({ latlng: { ...value, wrap: () => ({ lat: value.lat, lng: value.lng }) } })
    }))
    return () => listeners.forEach(listener => listener.remove())
  }, [map, events])
  return map
}
