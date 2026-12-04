import { Children, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react'
import { loadGoogleMaps, onGoogleMapFailure, type GoogleMapsSdk, type GoogleMapInstance, type GoogleMarkerInstance, type GooglePoint } from './google-sdk'
import { MapContext as Context, useMap, type MapAdapter, type PointInput } from './google-map-context'
import './google-map.css'

const point = (value: PointInput): GooglePoint => Array.isArray(value) ? { lat: value[0], lng: value[1] } : value
function bounds(value: unknown): { south: number; west: number; north: number; east: number } {
  if (Array.isArray(value) && value.length === 2) {
    const a = point(value[0] as PointInput), b = point(value[1] as PointInput)
    return { south: Math.min(a.lat, b.lat), west: Math.min(a.lng, b.lng), north: Math.max(a.lat, b.lat), east: Math.max(a.lng, b.lng) }
  }
  const box = value as { getSouth(): number; getWest(): number; getNorth(): number; getEast(): number }
  return { south: box.getSouth(), west: box.getWest(), north: box.getNorth(), east: box.getEast() }
}
interface Props {
  children?: ReactNode; className?: string; center: PointInput; zoom?: number; minZoom?: number; maxZoom?: number
  maxBounds?: unknown; maxBoundsViscosity?: number; zoomControl?: boolean; scrollWheelZoom?: boolean
  zoomAnimation?: boolean; fadeAnimation?: boolean; markerZoomAnimation?: boolean
}
export function MapContainer({ children, className = '', ...props }: Props) {
  const canvas = useRef<HTMLDivElement>(null), initial = useRef(props)
  const [map, setMap] = useState<MapAdapter | null>(null)
  const [error, setError] = useState(false), [revision, setRevision] = useState(0)
  useEffect(() => {
    const element = canvas.current!; let live = true, raw: GoogleMapInstance | undefined, loaded: GoogleMapsSdk | undefined
    const unsubscribe = onGoogleMapFailure(() => { if (live) setError(true) })
    loadGoogleMaps().then(sdk => {
      if (!live) return
      loaded = sdk
      const options = initial.current, center = point(options.center)
      raw = new sdk.Map(element, { center, zoom: options.zoom ?? 13, minZoom: options.minZoom ?? 1, maxZoom: options.maxZoom ?? 20,
        mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID',
        zoomControl: true, zoomControlOptions: { position: sdk.ControlPosition.RIGHT_BOTTOM },
        mapTypeControl: false, streetViewControl: false, fullscreenControl: false, clickableIcons: false,
        scrollwheel: options.scrollWheelZoom ?? false, keyboardShortcuts: false,
        ...(options.maxBounds ? { restriction: { latLngBounds: bounds(options.maxBounds), strictBounds: true } } : {}) })
      const instance = raw
      setMap({ raw: instance, sdk, getContainer: () => element,
        invalidateSize: () => sdk.event.trigger(instance, 'resize'),
        getCenter: () => { const current = instance.getCenter(); const value = current ? { lat: current.lat(), lng: current.lng() } : center; return { ...value, wrap: () => value } },
        panBy: ([x, y]) => instance.panBy(x, y),
        setView: (value, zoom, frame) => { if (frame?.animate) { instance.setZoom(zoom); instance.panTo(point(value)) } else instance.moveCamera({ center: point(value), zoom }) },
        fitBounds: (value, frame) => {
          const box = bounds(value), pad = Math.max(...(frame?.padding ?? [24, 24]))
          const lat = (degrees: number) => Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, degrees)) * Math.PI / 360))
          const x = Math.max((box.east - box.west) / 360, 1e-9), y = Math.max((lat(box.north) - lat(box.south)) / (2 * Math.PI), 1e-9)
          const zoom = Math.max(options.minZoom ?? 1, Math.min(frame?.maxZoom ?? 15, Math.floor(Math.log2(Math.min(
            Math.max(100, element.clientWidth - 2 * pad) / (256 * x), Math.max(100, element.clientHeight - 2 * pad) / (256 * y))))))
          instance.moveCamera({ center: { lat: (box.south + box.north) / 2, lng: (box.west + box.east) / 2 }, zoom })
        },
      })
    }).catch(() => { if (live) setError(true) })
    return () => { live = false; unsubscribe(); if (raw) loaded?.event.clearInstanceListeners(raw); element.replaceChildren() }
  }, [revision])
  return <div className={'google-map-shell ' + className} data-map-gestures>
    <div ref={canvas} className="google-map-canvas" tabIndex={0} role="region" aria-label="Bản đồ Google Maps" />
    {(!map || error) && <div className="google-map-feedback" role="status" data-map-provider="Google Maps">
      <span>{error ? 'Chưa tải được Google Maps. Kiểm tra cấu hình và kết nối.' : 'Đang tải Google Maps…'}</span>
      {error && <button type="button" className="btn btn-outline" onClick={() => { setError(false); setMap(null); setRevision(v => v + 1) }}>Thử tải lại bản đồ</button>}
    </div>}
    {map && !error && <Context.Provider value={map}>{children}</Context.Provider>}
  </div>
}
interface MarkerProps { position: PointInput; title?: string; alt?: string; children?: ReactNode
  icon?: { options: { html?: string | Element | false } }; eventHandlers?: { click?: () => void } }
function childText(children: ReactNode): string {
  return Children.toArray(children).map(child => typeof child === 'string' ? child : isValidElement<{ children?: ReactNode }>(child) ? childText(child.props.children) : '').join('')
}
export function Marker({ position, icon, title = '', children, eventHandlers }: MarkerProps) {
  const map = useMap(), initial = useRef(position), marker = useRef<GoogleMarkerInstance | null>(null), click = useRef(eventHandlers?.click)
  useEffect(() => { click.current = eventHandlers?.click }, [eventHandlers?.click])
  useEffect(() => {
    const content = document.createElement('div'); content.className = 'google-map-marker tracking-pin-shell'
    const html = icon?.options.html
    if (typeof html === 'string') content.innerHTML = html
    else if (html instanceof Element) content.append(html.cloneNode(true))
    else content.classList.add('google-map-default-pin')
    const instance = new map.sdk.marker.AdvancedMarkerElement({ map: map.raw, position: point(initial.current), content, title, gmpClickable: true,
      anchorLeft: '-50%', anchorTop: content.querySelector('.fleet-vehicle-pin') ? '-95%' : '-50%' })
    marker.current = instance
    const text = document.createElement('div'); text.textContent = title
    const info = new map.sdk.InfoWindow({ content: text })
    const listener = instance.addListener('click', () => { click.current?.(); if (title) info.open({ map: map.raw, anchor: instance }) })
    return () => { listener.remove(); info.close(); instance.map = null; marker.current = null }
  }, [map, icon, title])
  useEffect(() => { if (marker.current) marker.current.position = point(position) }, [position, map, icon, title])
  return <>{children && <span className="ui-visually-hidden">{childText(children)}</span>}</>
}
export function Popup({ children }: { children?: ReactNode; permanent?: boolean; direction?: string }) { return <>{children}</> }
export const Tooltip = Popup
export function ZoomControl(props: { position?: string }) { void props; return null }
export function CircleMarker({ center, children }: { center: PointInput; children?: ReactNode; radius?: number; pathOptions?: unknown }) {
  return <Marker position={center} title={childText(children)}>{children}</Marker>
}
export function Circle({ center, radius }: { center: PointInput; radius: number; pathOptions?: unknown }) {
  const map = useMap()
  useEffect(() => {
    const overlay = new map.sdk.Circle({ map: map.raw, center: point(center), radius, fillColor: '#7c3aed', strokeColor: '#7c3aed', fillOpacity: .06, strokeWeight: 2 })
    return () => overlay.setMap(null)
  }, [map, center, radius])
  return null
}
export function Rectangle({ bounds: box }: { bounds: unknown; pathOptions?: unknown }) {
  const map = useMap()
  useEffect(() => {
    const overlay = new map.sdk.Rectangle({ map: map.raw, bounds: bounds(box), fillColor: '#7c3aed', strokeColor: '#7c3aed', fillOpacity: .06, strokeWeight: 2 })
    return () => overlay.setMap(null)
  }, [map, box])
  return null
}
