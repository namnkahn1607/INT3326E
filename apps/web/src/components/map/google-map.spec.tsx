import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MapContainer, Marker } from './google-map'

const mocks = vi.hoisted(() => ({ load: vi.fn(), Map: vi.fn(), Marker: vi.fn(), clear: vi.fn(), move: vi.fn(), selected: vi.fn() }))
vi.mock('./google-sdk', () => ({ loadGoogleMaps: mocks.load, onGoogleMapFailure: () => () => {} }))
let node: HTMLDivElement, root: Root
let marker: { position: unknown; map: unknown; addListener: ReturnType<typeof vi.fn> }
const icon = { options: { html: '<span class="fleet-vehicle-pin">vehicle</span>' } }
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  const map = { moveCamera: mocks.move, addListener: vi.fn(() => ({ remove: vi.fn() })) }
  marker = { position: null, map, addListener: vi.fn(() => ({ remove: vi.fn() })) }
  mocks.Map.mockImplementation(function () { return map })
  mocks.Marker.mockImplementation(function () { return marker })
  mocks.load.mockResolvedValue({ Map: mocks.Map, marker: { AdvancedMarkerElement: mocks.Marker },
    InfoWindow: class { open() {} close() {} }, ControlPosition: { RIGHT_BOTTOM: 1 }, event: { clearInstanceListeners: mocks.clear } })
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })
async function render(lat = 21) {
  await act(async () => root.render(<MapContainer center={[lat, 105]} zoom={13}>
    <Marker position={[lat, 105]} icon={icon} title="Driver" eventHandlers={{ click: mocks.selected }} />
  </MapContainer>))
}
it('updates GPS on the existing map/marker without a new billable map load or camera reset', async () => {
  await render(); await render(21.01)
  expect(mocks.Map).toHaveBeenCalledTimes(1)
  expect(mocks.Marker).toHaveBeenCalledTimes(1)
  expect(marker.position).toEqual({ lat: 21.01, lng: 105 })
  expect(mocks.move).not.toHaveBeenCalled()
  expect(mocks.Marker.mock.calls[0][0]).toMatchObject({ title: 'Driver', gmpClickable: true })
  marker.addListener.mock.calls[0][1]()
  expect(mocks.selected).toHaveBeenCalledTimes(1)
})
it('cleans up marker/listeners on unmount', async () => {
  await render()
  await act(async () => root.render(null))
  expect(marker.map).toBeNull()
  expect(mocks.clear).toHaveBeenCalledTimes(1)
})
it('shows a retryable map error without losing the page', async () => {
  mocks.load.mockRejectedValue(new Error('not configured'))
  await render()
  expect(node.querySelector('[role=status]')).not.toBeNull()
  expect(node.querySelector('button')).not.toBeNull()
  expect(mocks.Map).not.toHaveBeenCalled()
})
