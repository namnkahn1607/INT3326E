import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { divIcon, type Map as LeafletMap, type Marker as LeafletMarker } from 'leaflet'
import { useMap } from 'react-leaflet'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MapContainer, Marker, Popup } from './google-map'

const mocks = vi.hoisted(() => ({ create: vi.fn(), add: vi.fn(), remove: vi.fn(), selected: vi.fn(), events: new Map<string, () => void>() }))
vi.mock('./openfreemap-layer', () => ({ attribution: 'OpenFreeMap © OpenMapTiles © OpenStreetMap', createBaseLayer: mocks.create }))
let node: HTMLDivElement, root: Root, map: LeafletMap, marker: LeafletMarker | null
const icon = divIcon({ html: '<span>vehicle</span>' })
function Capture() { const current = useMap(); useEffect(() => { map = current }, [current]); return null }
beforeEach(() => {
  vi.clearAllMocks(); mocks.events.clear(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  mocks.create.mockImplementation(() => ({ addTo: mocks.add, remove: mocks.remove,
    getMaplibreMap: () => ({ on: (event: string, handler: () => void) => mocks.events.set(event, handler) }) }))
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals(); vi.useRealTimers() })
async function render(lat = 21) {
  await act(async () => root.render(<MapContainer center={[lat, 105]} zoom={13}>
    <Capture /><Marker ref={value => { marker = value }} position={[lat, 105]} icon={icon} title="Driver" eventHandlers={{ click: mocks.selected }}><Popup>Driver</Popup></Marker>
  </MapContainer>))
}
it('updates GPS on the existing map and marker without resetting the camera or loading Google', async () => {
  await render(); const firstMap = map, firstMarker = marker
  const camera = vi.spyOn(map, 'setView')
  await render(21.01)
  expect(map).toBe(firstMap); expect(marker).toBe(firstMarker)
  expect(marker!.getLatLng()).toMatchObject({ lat: 21.01, lng: 105 })
  expect(mocks.create).toHaveBeenCalledTimes(1); expect(camera).not.toHaveBeenCalled()
  marker!.fire('click'); expect(mocks.selected).toHaveBeenCalledTimes(1)
  expect(document.querySelector('script[src*="maps.googleapis.com"]')).toBeNull()
  expect(node.textContent).toContain('OpenStreetMap')
})
it('removes the renderer and its map on unmount', async () => {
  await render(); const remove = vi.spyOn(map, 'remove')
  await act(async () => root.render(null))
  expect(mocks.remove).toHaveBeenCalledTimes(1); expect(remove).toHaveBeenCalledTimes(1)
})
it('keeps markers available and retries a failed basemap', async () => {
  await render()
  await act(async () => mocks.events.get('error')!())
  expect(node.textContent).toContain('Chưa tải được bản đồ')
  expect(node.querySelector('.leaflet-marker-icon')).not.toBeNull()
  await act(async () => node.querySelector<HTMLButtonElement>('.interactive-map-status button')!.click())
  expect(mocks.remove).toHaveBeenCalledTimes(1); expect(mocks.create).toHaveBeenCalledTimes(2)
  await act(async () => mocks.events.get('load')!())
  expect(node.querySelector('.interactive-map-status')).toBeNull()
})
it('shows retry when the provider module cannot initialize', async () => {
  mocks.create.mockImplementation(() => { throw new Error('WebGL unavailable') })
  await render()
  expect(node.querySelector('.interactive-map-status button')).not.toBeNull()
  expect(node.querySelector('[data-map-gestures]')).not.toBeNull()
})
