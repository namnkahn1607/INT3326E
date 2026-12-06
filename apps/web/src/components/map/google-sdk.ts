export interface GooglePoint { lat: number; lng: number }
export interface GoogleListener { remove(): void }
export interface GoogleMapInstance {
  moveCamera(options: { center: GooglePoint; zoom: number }): void
  panTo(point: GooglePoint): void; panBy(x: number, y: number): void; setZoom(zoom: number): void
  getZoom(): number | undefined; getCenter(): { lat(): number; lng(): number } | undefined
  addListener(name: string, handler: (event?: { latLng?: { lat(): number; lng(): number } }) => void): GoogleListener
}
export interface GoogleMarkerInstance {
  position: GooglePoint; map: GoogleMapInstance | null
  addListener(name: string, handler: () => void): GoogleListener
}
interface Overlay { setMap(map: GoogleMapInstance | null): void }
export interface GoogleMapsSdk {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMapInstance
  marker: { AdvancedMarkerElement: new (options: Record<string, unknown>) => GoogleMarkerInstance }
  Circle: new (options: Record<string, unknown>) => Overlay
  Rectangle: new (options: Record<string, unknown>) => Overlay
  InfoWindow: new (options: Record<string, unknown>) => { open(options: Record<string, unknown>): void; close(): void }
  ControlPosition: Record<string, number>
  event: { trigger(map: GoogleMapInstance, name: string): void; clearInstanceListeners(map: GoogleMapInstance): void }
}
type GoogleWindow = Window & { google?: { maps: GoogleMapsSdk }; __parcelFlowMapsReady?: () => void; gm_authFailure?: () => void }
let pending: Promise<GoogleMapsSdk> | null = null
const failures = new Set<() => void>()
export function onGoogleMapFailure(listener: () => void) { failures.add(listener); return () => { failures.delete(listener) } }
export function loadGoogleMaps(): Promise<GoogleMapsSdk> {
  const browser = window as GoogleWindow
  if (browser.google?.maps.marker?.AdvancedMarkerElement) return Promise.resolve(browser.google.maps)
  if (pending) return pending
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  if (!key) return Promise.reject(new Error('Google Maps JavaScript key is not configured'))
  pending = new Promise<GoogleMapsSdk>((resolve, reject) => {
    const script = document.createElement('script')
    const previousFailure = browser.gm_authFailure
    const authFailure = () => { previousFailure?.(); failures.forEach(listener => listener()); fail() }
    const fail = () => {
      clearTimeout(timer); script.remove(); pending = null
      if (browser.gm_authFailure === authFailure) browser.gm_authFailure = previousFailure
      delete browser.__parcelFlowMapsReady
      reject(new Error('Google Maps unavailable'))
    }
    const timer = setTimeout(fail, 15000)
    browser.__parcelFlowMapsReady = () => {
      clearTimeout(timer)
      if (!browser.google?.maps.marker?.AdvancedMarkerElement) { fail(); return }
      resolve(browser.google.maps)
    }
    browser.gm_authFailure = authFailure
    const url = new URL('https://maps.googleapis.com/maps/api/js')
    url.search = new URLSearchParams({ key, v: 'weekly', libraries: 'marker', language: 'vi', region: 'VN',
      loading: 'async', callback: '__parcelFlowMapsReady' }).toString()
    script.src = url.href; script.async = true; script.onerror = fail; document.head.append(script)
  })
  return pending
}
