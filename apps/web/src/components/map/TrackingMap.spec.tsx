import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackingMap, type TrackingPin } from './TrackingMap'
import type { DivIcon } from 'leaflet'

const map = vi.hoisted(() => ({ fitBounds: vi.fn(), setView: vi.fn(), reduced: true }))
vi.mock('./google-map-context', () => ({ useMap: () => map }))
vi.mock('./google-map', () => ({
  MapContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Marker: ({ icon, title }: { icon: DivIcon; title: string }) => <div data-marker={title} dangerouslySetInnerHTML={{ __html: icon.options.html as string }} />,
  ZoomControl: () => null, Popup: () => null, useMap: () => map,
}))
vi.mock('./OsmBaseLayer', () => ({ OsmBaseLayer: () => null }))
vi.mock('../../features/auth/motion', () => ({ useReducedMotion: () => map.reduced }))

let node: HTMLDivElement, root: Root
const fixed: TrackingPin[] = [
  { id: 'pickup', label: 'Lấy', kind: 'pickup', position: { lat: 21, lng: 105 } },
  { id: 'dropoff', label: 'Giao', kind: 'dropoff', position: { lat: 21.1, lng: 105.1 } },
]
const driver = (id = 'driver-a', lat = 21.05): TrackingPin => ({ id, label: 'Tài xế', kind: 'fresh', position: { lat, lng: 105.05 } })
const render = (pins: TrackingPin[], scope = 'customer:shipment', selectedId?: string) =>
  act(async () => root.render(<TrackingMap pins={pins} scope={scope} selectedId={selectedId} />))
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.clearAllMocks(); map.reduced = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })

describe('Tracking viewport', () => {
  it('centers fleet selection immediately while preserving shipment motion preferences', async () => {
    map.reduced = false
    await render([driver()], 'fleet', 'driver-a')
    expect(map.setView).toHaveBeenLastCalledWith([21.05, 105.05], 14, { animate: false })
    await render([...fixed, driver()], 'shipment', 'driver-a')
    expect(map.setView).toHaveBeenLastCalledWith([21.05, 105.05], 14, { animate: true })
  })
  it('uses colored motorcycle icons only for fleet pins, leaving shipment markers unchanged', async () => {
    await render([...fixed, driver(), ...(['active', 'stopped', 'offline'] as const).map(vehicleState => ({ ...driver(vehicleState), vehicleState }))])
    expect(node.querySelectorAll('.fleet-vehicle-pin img')).toHaveLength(3)
    for (const state of ['active', 'stopped', 'offline']) {
      const image = node.querySelector('.fleet-vehicle-pin--' + state + ' img')!
      expect(image.getAttribute('src')).toContain('/' + state + '.webp')
      expect(image.getAttribute('alt')).toBe('')
    }
    expect(node.querySelectorAll('.tracking-pin')).toHaveLength(3)
    expect(node.querySelector('.tracking-pin--pickup')).not.toBeNull()
    expect(node.querySelector('.tracking-pin--dropoff')).not.toBeNull()
  })
  it('fits the first driver, then preserves panning across new GPS and transient marker removal', async () => {
    await render(fixed); await render([...fixed, driver()])
    expect(map.fitBounds).toHaveBeenCalledTimes(2)
    await render([...fixed, driver('driver-a', 21.06)])
    await render(fixed); await render([...fixed, driver('driver-a', 21.07)])
    expect(map.fitBounds).toHaveBeenCalledTimes(2)
    await render([...fixed, driver('driver-b')])
    expect(map.fitBounds).toHaveBeenCalledTimes(3)
  })
  it('refits when the shipment, account or fixed delivery points change', async () => {
    await render(fixed)
    await render(fixed, 'other-customer:shipment')
    await render(fixed, 'other-customer:other-shipment')
    await render([fixed[0], { ...fixed[1], position: { lat: 21.2, lng: 105.2 } }], 'other-customer:other-shipment')
    expect(map.fitBounds).toHaveBeenCalledTimes(4)
  })
  it('honors an explicitly selected driver without motion when reduced motion is enabled', async () => {
    await render([...fixed, driver()], 'fleet', 'driver-a')
    expect(map.setView).toHaveBeenCalledWith([21.05, 105.05], 14, { animate: false })
    await render([...fixed, driver('driver-a', 21.06)], 'fleet', 'driver-a')
    expect(map.setView).toHaveBeenCalledTimes(1)
  })
})
